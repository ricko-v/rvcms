import { ForbiddenError } from '@rvcms/core';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    if (this.buckets.size > 1000) {
      for (const [k, timestamps] of this.buckets) {
        const active = timestamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          this.buckets.delete(k);
        } else {
          this.buckets.set(k, active);
        }
      }
    }

    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((t) => t > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + this.windowMs - now) / 1000),
      );
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    active.push(now);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  }
}

export interface RouteHandlerSecurityOptions {
  /**
   * When true, trust `X-Forwarded-For`, `X-Real-IP`, and `X-Forwarded-Host`
   * headers from a reverse proxy. Defaults to false to prevent header spoofing.
   */
  trustProxy?: boolean;
  rateLimit?: {
    enabled?: boolean;
    loginMax?: number;
    loginWindowMs?: number;
    forgotMax?: number;
    forgotWindowMs?: number;
    authMutationMax?: number;
    authMutationWindowMs?: number;
    formSubmitMax?: number;
    formSubmitWindowMs?: number;
    analyticsMax?: number;
    analyticsWindowMs?: number;
  };
  csrf?: {
    enabled?: boolean;
    allowedOrigins?: string[];
    requireOrigin?: boolean;
  };
}

export interface CsrfVerifyOptions {
  allowedOrigins?: string[];
  trustProxy?: boolean;
  requireOrigin?: boolean;
}

export function getClientIp(request: Request, trustProxy = false): string {
  if (!trustProxy) return 'direct';
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function getAllowedOrigins(
  url: URL,
  request: Request,
  extra?: string[],
  trustProxy = false,
): Set<string> {
  const origins = new Set<string>([url.origin]);
  if (trustProxy) {
    const forwardedHost = request.headers
      .get('x-forwarded-host')
      ?.split(',')[0]
      ?.trim();
    if (forwardedHost) {
      const proto =
        request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
        url.protocol.replace(/:$/, '') ||
        'http';
      origins.add(`${proto}://${forwardedHost}`);
    }
  }
  if (extra) {
    for (const origin of extra) {
      if (origin) origins.add(origin);
    }
  }
  return origins;
}

export function verifyCsrfOrigin(
  request: Request,
  url: URL,
  optionsOrAllowedOrigins?: string[] | CsrfVerifyOptions,
): void {
  const opts: CsrfVerifyOptions = Array.isArray(optionsOrAllowedOrigins)
    ? { allowedOrigins: optionsOrAllowedOrigins }
    : (optionsOrAllowedOrigins ?? {});
  const allowed = getAllowedOrigins(
    url,
    request,
    opts.allowedOrigins,
    opts.trustProxy === true,
  );
  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  if (fetchSite === 'cross-site') {
    if (!origin || origin === 'null' || !allowed.has(origin)) {
      throw new ForbiddenError('Cross-site request blocked by CSRF protection.');
    }
  }

  if (fetchSite === 'same-site') {
    if (!origin || origin === 'null' || !allowed.has(origin)) {
      throw new ForbiddenError('Same-site origin mismatch blocked by CSRF protection.');
    }
  }

  if (origin !== null) {
    if (origin === 'null' || !allowed.has(origin)) {
      throw new ForbiddenError('Origin mismatch blocked by CSRF protection.');
    }
    return;
  }

  if (referer !== null) {
    let refererOrigin: string;
    try {
      refererOrigin = new URL(referer).origin;
    } catch {
      throw new ForbiddenError('Referer mismatch blocked by CSRF protection.');
    }
    if (!allowed.has(refererOrigin)) {
      throw new ForbiddenError('Referer mismatch blocked by CSRF protection.');
    }
    return;
  }

  if (opts.requireOrigin === true && fetchSite !== 'same-origin') {
    throw new ForbiddenError(
      'Missing Origin or Referer header blocked by CSRF protection.',
    );
  }
}
