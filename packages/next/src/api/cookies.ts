export function parseCookies(
  cookieHeader: string | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

export interface CookieOptions {
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
}

export function serializeSessionCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  options: CookieOptions = {},
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? '/'}`,
    'HttpOnly',
    `SameSite=${options.sameSite ?? 'Lax'}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function serializeClearCookie(
  name: string,
  options: CookieOptions = {},
): string {
  return serializeSessionCookie(name, '', 0, options);
}

export function extractCredentials(
  request: Request,
  cookieName: string,
): { sessionToken: string | null; apiKey: string | null } {
  const apiKeyHeader = request.headers.get('x-api-key')?.trim();
  if (apiKeyHeader) {
    return { apiKey: apiKeyHeader, sessionToken: null };
  }

  const authHeader = request.headers.get('authorization')?.trim();
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.startsWith('rvcms_')) {
      return { apiKey: bearer, sessionToken: null };
    }
    if (bearer) {
      return { apiKey: null, sessionToken: bearer };
    }
  }

  const cookies = parseCookies(request.headers.get('cookie'));
  return {
    apiKey: null,
    sessionToken: cookies[cookieName] ?? null,
  };
}
