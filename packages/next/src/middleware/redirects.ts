export interface RVCMSRedirectProxyOptions {
  apiBasePath?: string;
  internalOrigin?: string;
  ignorePrefixes?: string[];
  timeoutMs?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  fetch?: typeof globalThis.fetch;
}

const DEFAULT_IGNORE_PREFIXES = ['/admin', '/api', '/_next'];
const STATIC_ASSET_PATTERN = /\.[a-zA-Z0-9]{1,8}$/;

/**
 * Pure Web-API helper for Next.js Proxy / Middleware.
 * Resolves incoming GET/HEAD paths against `/api/cms/redirects/resolve`
 * and fails open (`null`) on errors or timeouts.
 */
export function createRVCMSRedirectProxy(
  options: RVCMSRedirectProxyOptions = {},
): (request: Request) => Promise<Response | null> {
  const apiBasePath = (options.apiBasePath ?? '/api/cms').replace(/\/+$/, '');
  const ignorePrefixes = options.ignorePrefixes ?? DEFAULT_IGNORE_PREFIXES;
  const timeoutMs = options.timeoutMs ?? 1500;
  const cacheTtlMs = options.cacheTtlMs ?? 30_000;
  const maxCacheEntries = options.maxCacheEntries ?? 500;
  const fetchFn = options.fetch ?? globalThis.fetch;
  const missCache = new Map<string, number>();

  return async (request: Request): Promise<Response | null> => {
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return null;
    }

    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return null;
    }

    const { pathname } = url;
    if (
      pathname.length > 512 ||
      ignorePrefixes.some((prefix) => pathname.startsWith(prefix)) ||
      STATIC_ASSET_PATTERN.test(pathname)
    ) {
      return null;
    }

    const now = Date.now();
    if (cacheTtlMs > 0) {
      const expiresAt = missCache.get(pathname);
      if (expiresAt !== undefined) {
        if (expiresAt > now) {
          return null;
        }
        missCache.delete(pathname);
      }
    }

    let baseOrigin = '';
    if (
      typeof options.internalOrigin === 'string' &&
      /^https?:\/\//i.test(options.internalOrigin.trim())
    ) {
      try {
        baseOrigin = new URL(options.internalOrigin.trim()).origin;
      } catch {
        return null;
      }
    } else if (url.protocol === 'http:' || url.protocol === 'https:') {
      baseOrigin = url.origin;
    } else {
      return null;
    }

    const resolveUrl = `${baseOrigin}${apiBasePath}/redirects/resolve?path=${encodeURIComponent(pathname)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetchFn(resolveUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return null;

      const data = (await res.json()) as {
        matched?: boolean;
        toUrl?: unknown;
        statusCode?: unknown;
      };
      if (!data?.matched || typeof data.toUrl !== 'string' || !data.toUrl.trim()) {
        if (cacheTtlMs > 0) {
          if (missCache.size >= maxCacheEntries) {
            const oldestKey = missCache.keys().next().value;
            if (oldestKey !== undefined) {
              missCache.delete(oldestKey);
            }
          }
          missCache.set(pathname, Date.now() + cacheTtlMs);
        }
        return null;
      }

      const rawTarget = data.toUrl.trim();
      if (
        rawTarget.startsWith('//') ||
        rawTarget.startsWith('/\\') ||
        /[\x00-\x1f\x7f]/.test(rawTarget)
      ) {
        return null;
      }
      const destination = new URL(rawTarget, url.origin);
      if (
        destination.protocol !== 'http:' &&
        destination.protocol !== 'https:'
      ) {
        return null;
      }
      if (url.search && !rawTarget.includes('?')) {
        destination.search = url.search;
      }
      if (destination.href === url.href) {
        return null;
      }

      const status = Number(data.statusCode) === 302 ? 302 : 301;
      return Response.redirect(destination.toString(), status);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}
