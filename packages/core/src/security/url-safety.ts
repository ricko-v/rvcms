import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ValidationError } from '../errors.js';

const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;

const BLOCKED_WEBHOOK_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'ip6-localhost',
  'ip6-loopback',
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a = 0, b = 0] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(raw: string): number[] | null {
  const withoutZone = raw.split('%')[0] ?? raw;
  const lower = withoutZone.toLowerCase();

  // Check dotted IPv4 tail (e.g. ::ffff:127.0.0.1)
  const lastColon = lower.lastIndexOf(':');
  if (lastColon !== -1 && lower.includes('.')) {
    const ipv4Tail = lower.slice(lastColon + 1);
    if (isIP(ipv4Tail) !== 4) return null;
    const octets = ipv4Tail.split('.').map(Number);
    const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    const prefix = `${lower.slice(0, lastColon + 1)}${high.toString(16)}:${low.toString(16)}`;
    return expandIpv6(prefix);
  }

  const halves = lower.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const parts = segment.split(':');
    const out: number[] = [];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      out.push(Number.parseInt(part, 16));
    }
    return out;
  };

  const left = parseGroups(halves[0] ?? '');
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseGroups(halves[1] ?? '');
  if (!right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;

  // :: (unspecified) and ::1 (loopback)
  const allZeroPrefix =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;
  if (allZeroPrefix && groups[6] === 0 && (groups[7] === 0 || groups[7] === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:0:0/96
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const g6 = groups[6] ?? 0;
    const g7 = groups[7] ?? 0;
    const mappedIpv4 = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateIpv4(mappedIpv4);
  }

  const first = groups[0] ?? 0;
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 (unique local)
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)

  return false;
}

export function isPrivateIpAddress(ip: string): boolean {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '');
  const version = isIP(trimmed);
  if (version === 4) return isPrivateIpv4(trimmed);
  if (version === 6) return isPrivateIpv6(trimmed);
  return false;
}

export function validateWebhookUrl(
  rawUrl: string,
  options: { allowPrivate?: boolean } = {},
): URL {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new ValidationError([
      { path: 'url', message: 'A valid HTTP or HTTPS webhook URL is required.' },
    ]);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError([
      { path: 'url', message: 'Webhook URL is not a valid URL.' },
    ]);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError([
      { path: 'url', message: 'Webhook URL must use http:// or https://.' },
    ]);
  }

  if (options.allowPrivate) {
    return parsed;
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError([
      { path: 'url', message: 'Webhook URL must not include credentials.' },
    ]);
  }

  const rawHostname = parsed.hostname.trim().toLowerCase().replace(/\.+$/, '');
  const hostname = rawHostname.replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new ValidationError([
      { path: 'url', message: 'Webhook URL must include a valid hostname.' },
    ]);
  }

  if (
    BLOCKED_WEBHOOK_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new ValidationError([
      {
        path: 'url',
        message: `Webhook URL hostname "${hostname}" is not allowed (private or local destination).`,
      },
    ]);
  }

  if (isIP(hostname) !== 0 && isPrivateIpAddress(hostname)) {
    throw new ValidationError([
      {
        path: 'url',
        message: `Webhook URL target IP "${hostname}" is not allowed (private, loopback, or link-local address).`,
      },
    ]);
  }

  return parsed;
}

export async function assertPublicWebhookDns(hostname: string): Promise<void> {
  const clean = hostname.trim().replace(/^\[|\]$/g, '');
  if (!clean) {
    throw new ValidationError([
      { path: 'url', message: 'Webhook URL must include a valid hostname.' },
    ]);
  }
  if (isIP(clean) !== 0) {
    if (isPrivateIpAddress(clean)) {
      throw new ValidationError([
        {
          path: 'url',
          message: `Webhook URL target IP "${clean}" is not allowed (private, loopback, or link-local address).`,
        },
      ]);
    }
    return;
  }

  let records: Array<{ address: string }>;
  try {
    records = await lookup(clean, { all: true, verbatim: true });
  } catch {
    throw new ValidationError([
      { path: 'url', message: `Webhook hostname "${clean}" could not be resolved.` },
    ]);
  }

  if (records.length === 0) {
    throw new ValidationError([
      { path: 'url', message: `Webhook hostname "${clean}" did not resolve to any IP address.` },
    ]);
  }

  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new ValidationError([
        {
          path: 'url',
          message: `Webhook hostname "${clean}" resolves to a private or reserved IP address (${record.address}).`,
        },
      ]);
    }
  }
}

export function validateSafeRedirectUrl(rawUrl: string): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new ValidationError([
      { path: 'toUrl', message: 'Target URL is required and must be valid.' },
    ]);
  }

  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    throw new ValidationError([
      { path: 'toUrl', message: 'Protocol-relative redirect URLs are not allowed.' },
    ]);
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.includes('\\')) {
      throw new ValidationError([
        { path: 'toUrl', message: 'Relative redirect URL must not contain backslashes.' },
      ]);
    }
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError([
      { path: 'toUrl', message: 'Redirect destination must be a relative path starting with "/" or an http(s) URL.' },
    ]);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError([
      { path: 'toUrl', message: `Redirect URL scheme "${parsed.protocol}" is not allowed.` },
    ]);
  }

  return trimmed;
}

export function sanitizeRelativeRedirect(
  raw: string | null | undefined,
  fallback = '/',
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    CONTROL_CHAR_REGEX.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}
