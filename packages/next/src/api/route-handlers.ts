import {
  escapeCsvCell,
  ForbiddenError,
  generateOpenApiSpec,
  matchPluginRoute,
  normalizeRedirectPath,
  NotFoundError,
  parseCsvToRecords,
  RVCMSError,
  serializeDocumentsToCsv,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
  validateSafeRedirectUrl,
  validateWebhookUrl,
  type AdminThemeCustomization,
  type BaseDocument,
  type DocumentStatus,
  type FindQuery,
  type MenuLocation,
  type RequestContext,
  type RVCMS,
  type SiteThemeCustomization,
  type SystemPermissionKey,
  type UserRole,
  type WhereClause,
} from '@rvcms/core';
import {
  extractCredentials,
  serializeClearCookie,
  serializeSessionCookie,
} from './cookies.js';
import {
  getClientIp,
  SlidingWindowRateLimiter,
  verifyCsrfOrigin,
  type RouteHandlerSecurityOptions,
} from './security.js';

export interface RouteHandlerContext {
  params: Promise<{ slug?: string[] }> | { slug?: string[] };
}

export type RouteHandler = (
  request: Request,
  context: RouteHandlerContext,
) => Promise<Response>;

export interface RVCMSRouteHandlers {
  GET: RouteHandler;
  POST: RouteHandler;
  PATCH: RouteHandler;
  PUT: RouteHandler;
  DELETE: RouteHandler;
}

function jsonResponse(
  data: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  const resHeaders = new Headers(headers);
  resHeaders.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), {
    status,
    headers: resHeaders,
  });
}

async function safeRevalidateSiteLayout(): Promise<void> {
  try {
    const cache = await import('next/cache');
    cache.revalidatePath('/', 'layout');
  } catch {
    // No-op outside a Next.js App Router runtime (e.g. unit tests)
  }
}

function errorResponse(error: unknown): Response {
  if (error instanceof RVCMSError) {
    const headers: Record<string, string> = {};
    if (
      error instanceof TooManyRequestsError &&
      error.retryAfterSeconds !== undefined
    ) {
      headers['Retry-After'] = String(error.retryAfterSeconds);
    }
    return jsonResponse(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      error.statusCode,
      headers,
    );
  }

  console.error('[rvcms] Unhandled API error:', error);

  return jsonResponse(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    },
    500,
  );
}

function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return request.url.startsWith('https://');
}

const DEFAULT_MAX_JSON_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_BULK_JSON_BYTES = 25 * 1024 * 1024; // 25 MB

async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader) {
    const parsedLen = Number(lenHeader);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new RVCMSError(
        'Request body exceeds maximum allowed size.',
        'PAYLOAD_TOO_LARGE',
        413,
      );
    }
  }
  const rawText = await request.text();
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new RVCMSError(
      'Request body exceeds maximum allowed size.',
      'PAYLOAD_TOO_LARGE',
      413,
    );
  }
  return rawText;
}

async function readJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<Record<string, unknown>> {
  try {
    const rawText = await readBoundedText(request, maxBytes);
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ValidationError([
        { path: '', message: 'Request body must be a JSON object' },
      ]);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof RVCMSError) throw error;
    throw new ValidationError([
      { path: '', message: 'Invalid JSON request body' },
    ]);
  }
}

function parsePopulateParam(url: URL): string[] | boolean | undefined {
  const populateParam = url.searchParams.get('populate')?.trim();
  if (!populateParam) return undefined;
  if (populateParam === 'true' || populateParam === '*') return true;
  if (populateParam === 'false') return false;
  const list = populateParam
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function parseListQuery(url: URL): FindQuery {
  const query: FindQuery = {};
  const pageParam = url.searchParams.get('page');
  if (pageParam !== null) {
    const n = Number(pageParam);
    if (Number.isFinite(n)) query.page = n;
  }

  const limitParam = url.searchParams.get('limit');
  if (limitParam !== null) {
    const n = Number(limitParam);
    if (Number.isFinite(n)) query.limit = n;
  }

  const sortParam = url.searchParams.get('sort');
  if (sortParam) {
    query.sort = sortParam.includes(',')
      ? sortParam.split(',').map((s) => s.trim()).filter(Boolean)
      : sortParam.trim();
  }

  const searchParam = url.searchParams.get('search');
  if (searchParam) {
    query.search = searchParam;
  }

  const statusParam = url.searchParams.get('status');
  if (
    statusParam === 'draft' ||
    statusParam === 'published' ||
    statusParam === 'all'
  ) {
    query.status = statusParam as DocumentStatus | 'all';
  }

  const whereParam = url.searchParams.get('where');
  if (whereParam) {
    try {
      const parsed = JSON.parse(whereParam) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('where must be an object');
      }
      query.where = parsed as WhereClause;
    } catch {
      throw new ValidationError([
        { path: 'where', message: 'Query parameter "where" must be valid JSON' },
      ]);
    }
  }

  const populate = parsePopulateParam(url);
  if (populate !== undefined) {
    query.populate = populate;
  }

  if (url.searchParams.get('includeDeleted') === 'true') {
    query.includeDeleted = true;
  }
  if (url.searchParams.get('onlyDeleted') === 'true') {
    query.onlyDeleted = true;
  }

  const localeParam = url.searchParams.get('locale')?.trim();
  if (localeParam) {
    query.locale = localeParam;
  }

  return query;
}

async function requireSystemPermission(
  cms: RVCMS,
  req: RequestContext,
  key: SystemPermissionKey,
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const allowed = await cms.hasSystemPermission(req, key);
  if (!allowed) {
    throw new ForbiddenError(`Permission "${key}" is required`);
  }
}

async function resolveSegments(context: RouteHandlerContext): Promise<string[]> {
  const resolved = await context.params;
  return (resolved.slug ?? []).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
}

function validateSafeKeySegments(segments: string[]): string {
  if (segments.length === 0) {
    throw new ValidationError([{ path: 'key', message: 'File key is required' }]);
  }
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\') || seg.includes('\0')) {
      throw new ValidationError([{ path: 'key', message: 'Invalid file key' }]);
    }
  }
  return segments.join('/');
}

const INLINE_SAFE_MEDIA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'application/pdf',
]);

function isInlineSafeMediaMime(rawMime: string): boolean {
  const mime = rawMime.split(';')[0]?.trim().toLowerCase() ?? '';
  if (INLINE_SAFE_MEDIA_MIMES.has(mime)) return true;
  if (
    mime.startsWith('audio/') ||
    mime.startsWith('video/') ||
    mime.startsWith('font/')
  ) {
    return true;
  }
  return false;
}

function sanitizeDownloadFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'download';
  const cleaned = base.replace(/[\r\n"\\;\x00-\x1f\x7f]/g, '_').trim();
  return cleaned || 'download';
}

export function createRVCMSRouteHandlers(
  getCMS: (request: Request) => Promise<RVCMS> | RVCMS,
  securityOptions?: RouteHandlerSecurityOptions,
): RVCMSRouteHandlers {
  const rateLimitEnabled = securityOptions?.rateLimit?.enabled !== false;
  const csrfEnabled = securityOptions?.csrf?.enabled !== false;
  const trustProxy = securityOptions?.trustProxy === true;
  const loginLimiter = new SlidingWindowRateLimiter(
    securityOptions?.rateLimit?.loginMax ?? 10,
    securityOptions?.rateLimit?.loginWindowMs ?? 15 * 60 * 1000,
  );
  const forgotLimiter = new SlidingWindowRateLimiter(
    securityOptions?.rateLimit?.forgotMax ?? 5,
    securityOptions?.rateLimit?.forgotWindowMs ?? 15 * 60 * 1000,
  );
  const authMutationLimiter = new SlidingWindowRateLimiter(
    securityOptions?.rateLimit?.authMutationMax ?? 10,
    securityOptions?.rateLimit?.authMutationWindowMs ?? 15 * 60 * 1000,
  );
  const formSubmitLimiter = new SlidingWindowRateLimiter(
    securityOptions?.rateLimit?.formSubmitMax ?? 15,
    securityOptions?.rateLimit?.formSubmitWindowMs ?? 15 * 60 * 1000,
  );
  const analyticsLimiter = new SlidingWindowRateLimiter(
    securityOptions?.rateLimit?.analyticsMax ?? 120,
    securityOptions?.rateLimit?.analyticsWindowMs ?? 60 * 1000,
  );

  const dispatch = async (
    method: string,
    request: Request,
    context: RouteHandlerContext,
  ): Promise<Response> => {
    try {
      const cms = await getCMS(request);
      const segments = await resolveSegments(context);
      const url = new URL(request.url);
      const cookieName = cms.config.auth.cookieName;
      const credentials = extractCredentials(request, cookieName);

      const isStateChanging =
        method === 'POST' ||
        method === 'PATCH' ||
        method === 'PUT' ||
        method === 'DELETE';
      if (
        csrfEnabled &&
        isStateChanging &&
        credentials.sessionToken &&
        !credentials.apiKey
      ) {
        verifyCsrfOrigin(request, url, {
          allowedOrigins: securityOptions?.csrf?.allowedOrigins,
          trustProxy,
          requireOrigin: securityOptions?.csrf?.requireOrigin,
        });
      }

      const reqCtx = await cms.auth.resolveRequestContext(credentials);
      const secure = isSecureRequest(request);

      const [first, second, third, fourth, fifth, sixth] = segments;

      // Health & Schema
      if (method === 'GET' && first === 'health' && segments.length === 1) {
        return jsonResponse({
          ok: true,
          db: cms.db.dialect,
          storage: cms.config.storage?.provider ?? null,
          email: cms.config.email?.provider ?? null,
        });
      }

      if (method === 'GET' && first === 'schema' && segments.length === 1) {
        const [needsSetup, appearance] = await Promise.all([
          cms.auth.hasUsers().then((has) => !has),
          cms.getAdminAppearance(),
        ]);
        const summary = cms.getSchemaSummary();
        return jsonResponse({
          ...summary,
          admin: {
            ...summary.admin,
            theme: {
              ...summary.admin.theme,
              defaultTheme: appearance.activeTheme,
            },
            customization: appearance.customization,
          },
          needsSetup,
        });
      }

      if (
        method === 'GET' &&
        first === 'openapi.json' &&
        segments.length === 1
      ) {
        const spec = generateOpenApiSpec(cms.config, {
          title: `${cms.config.admin.branding.title ?? 'rvcms'} API`,
          serverUrl: `${url.origin}/api/cms`,
        });
        return jsonResponse(spec, 200, { 'Cache-Control': 'no-store' });
      }

      if (method === 'GET' && first === 'activity' && segments.length === 1) {
        await requireSystemPermission(cms, reqCtx, 'activity');
        const result = await cms.find('audit_logs', parseListQuery(url), {
          req: reqCtx,
        });
        return jsonResponse(result);
      }

      if (first === 'analytics') {
        if (method === 'POST' && second === 'track' && segments.length === 2) {
          if (rateLimitEnabled) {
            const limitRes = analyticsLimiter.check(
              `analytics:${getClientIp(request, trustProxy)}`,
            );
            if (!limitRes.allowed) {
              return jsonResponse(
                { ok: false, recorded: false },
                429,
                { 'Retry-After': String(limitRes.retryAfterSeconds) },
              );
            }
          }
          const body = await readJsonBody(request);
          const result = await cms.recordAnalyticsEvent({
            path: typeof body.path === 'string' ? body.path : '',
            locale: typeof body.locale === 'string' ? body.locale : null,
            referrer: typeof body.referrer === 'string' ? body.referrer : null,
            device: typeof body.device === 'string' ? body.device : null,
            userAgent: request.headers.get('user-agent'),
            host: url.hostname,
          });
          return jsonResponse({ ok: true, recorded: result.recorded }, 202);
        }

        if (method === 'GET' && second === 'summary' && segments.length === 2) {
          if (!reqCtx.user) {
            throw new UnauthorizedError();
          }
          const daysParam = Number(url.searchParams.get('days') ?? 14);
          const summary = await cms.getAnalyticsSummary({
            days: Number.isFinite(daysParam) ? daysParam : 14,
            req: reqCtx,
          });
          return jsonResponse(summary);
        }
      }

      if (method === 'GET' && first === 'search' && segments.length === 1) {
        if (!reqCtx.user) {
          throw new UnauthorizedError();
        }
        const q = url.searchParams.get('q')?.trim() ?? '';
        const limitParam = Number(url.searchParams.get('limit') ?? 5);
        const results = await cms.globalSearch(q, {
          req: reqCtx,
          limitPerCollection: Number.isFinite(limitParam) ? limitParam : 5,
        });
        return jsonResponse({ query: q, results });
      }

      if (
        method === 'POST' &&
        first === 'publish-scheduled' &&
        segments.length === 1
      ) {
        if (!reqCtx.user) {
          throw new UnauthorizedError();
        }
        if (reqCtx.user.role !== 'admin' && reqCtx.user.role !== 'editor') {
          throw new ForbiddenError('Editor or admin access is required');
        }
        const result = await cms.publishDueScheduled({ req: reqCtx });
        return jsonResponse(result);
      }

      // Dynamic webhooks management
      if (first === 'webhooks') {
        await requireSystemPermission(cms, reqCtx, 'webhooks');

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find('webhooks', parseListQuery(url), {
            req: reqCtx,
          });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          if (body.url !== undefined) {
            validateWebhookUrl(String(body.url ?? ''), {
              allowPrivate: cms.config.allowPrivateWebhookUrls,
            });
          }
          const created = await cms.create('webhooks', body, { req: reqCtx });
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            if (body.url !== undefined) {
              validateWebhookUrl(String(body.url ?? ''), {
                allowPrivate: cms.config.allowPrivateWebhookUrls,
              });
            }
            const updated = await cms.update('webhooks', second, body, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }
          if (method === 'DELETE') {
            const deleted = await cms.delete('webhooks', second, {
              req: reqCtx,
            });
            return jsonResponse({ deleted });
          }
        }

        if (
          method === 'POST' &&
          second &&
          third === 'test' &&
          segments.length === 3
        ) {
          const result = await cms.testWebhook(second, { req: reqCtx });
          return jsonResponse(result);
        }
      }

      // Dynamic roles & permissions matrix
      if (first === 'roles') {
        if (method === 'GET' && segments.length === 1) {
          const result = await cms.listRoles({ req: reqCtx });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          await requireSystemPermission(cms, reqCtx, 'roles');
          const body = await readJsonBody(request);
          const created = await cms.create('roles', body, { req: reqCtx });
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            await requireSystemPermission(cms, reqCtx, 'roles');
            const body = await readJsonBody(request);
            const updated = await cms.update('roles', second, body, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            await requireSystemPermission(cms, reqCtx, 'roles');
            const existing = await cms.findById('roles', second, {
              req: reqCtx,
            });
            if (!existing) {
              throw new NotFoundError(`Role "${second}" not found.`);
            }
            if (existing.isSystem || existing.slug === 'admin') {
              throw new ValidationError([
                {
                  path: 'id',
                  message: 'Built-in system roles cannot be deleted.',
                },
              ]);
            }
            const deleted = await cms.delete('roles', second, { req: reqCtx });
            return jsonResponse({ deleted });
          }
        }
      }

      // Dynamic menus (Admin Sidebar & Frontend Navigation)
      if (first === 'menus') {
        if (method === 'GET' && second === 'resolve' && segments.length === 2) {
          const rawLoc = url.searchParams.get('location');
          const location: MenuLocation | undefined =
            rawLoc === 'admin' || rawLoc === 'frontend' ? rawLoc : undefined;
          const slug = url.searchParams.get('slug')?.trim() || undefined;
          const menus = await cms.getAccessibleMenus({
            location,
            slug,
            req: reqCtx,
          });
          return jsonResponse({ menus });
        }

        await requireSystemPermission(cms, reqCtx, 'menus');

        if (
          method === 'POST' &&
          second === 'seed-defaults' &&
          segments.length === 2
        ) {
          const result = await cms.seedDefaultMenus({ req: reqCtx });
          return jsonResponse(result);
        }

        if (
          method === 'POST' &&
          second &&
          third === 'sync' &&
          segments.length === 3
        ) {
          const result = await cms.syncMenuWithSchema(second, { req: reqCtx });
          return jsonResponse(result);
        }

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find('menus', parseListQuery(url), {
            req: reqCtx,
          });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const created = await cms.create('menus', body, { req: reqCtx });
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const updated = await cms.update('menus', second, body, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            const deleted = await cms.delete('menus', second, { req: reqCtx });
            return jsonResponse({ deleted });
          }
        }
      }

      // Dynamic Forms & Submissions
      if (first === 'forms') {
        // Public form definition & submit endpoints (no auth required)
        if (
          method === 'GET' &&
          second &&
          third === 'public' &&
          segments.length === 3
        ) {
          const form = await cms.getPublicForm(second);
          return jsonResponse(form);
        }

        if (
          method === 'POST' &&
          second &&
          third === 'submit' &&
          segments.length === 3
        ) {
          if (rateLimitEnabled) {
            const limitRes = formSubmitLimiter.check(
              `${getClientIp(request, trustProxy)}:${second}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many form submissions. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const body = await readJsonBody(request);
          const clientIp = getClientIp(request, trustProxy);
          const result = await cms.submitForm(second, body, {
            ipAddress: clientIp === 'direct' ? undefined : clientIp,
            userAgent: request.headers.get('user-agent') ?? undefined,
          });
          return jsonResponse(result, 201);
        }

        await requireSystemPermission(cms, reqCtx, 'forms');

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find('forms', parseListQuery(url), {
            req: reqCtx,
          });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const created = await cms.create('forms', body, { req: reqCtx });
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const updated = await cms.update('forms', second, body, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            const deleted = await cms.delete('forms', second, { req: reqCtx });
            return jsonResponse({ deleted });
          }
        }

        if (
          method === 'GET' &&
          second &&
          third === 'submissions' &&
          segments.length === 3
        ) {
          const statusFilter = url.searchParams.get('status')?.trim();
          const baseWhere: WhereClause =
            statusFilter &&
            (statusFilter === 'unread' ||
              statusFilter === 'read' ||
              statusFilter === 'archived')
              ? {
                  and: [
                    { formId: { equals: second } },
                    { status: { equals: statusFilter } },
                  ],
                }
              : { formId: { equals: second } };

          const format = url.searchParams.get('format')?.toLowerCase();
          if (format === 'csv') {
            const allSubs: BaseDocument[] = [];
            for (let page = 1; page <= 50; page++) {
              const res = await cms.find(
                'form_submissions',
                { where: baseWhere, sort: '-createdAt', page, limit: 100 },
                { req: reqCtx },
              );
              allSubs.push(...res.docs);
              if (!res.hasNextPage) break;
            }
            const dataKeys = new Set<string>();
            for (const sub of allSubs) {
              if (sub.data && typeof sub.data === 'object' && !Array.isArray(sub.data)) {
                for (const k of Object.keys(sub.data as Record<string, unknown>)) {
                  dataKeys.add(k);
                }
              }
            }
            const columns = ['id', 'createdAt', 'status', ...Array.from(dataKeys)];
            const lines = [columns.map((c) => escapeCsvCell(c)).join(',')];
            for (const sub of allSubs) {
              const subData =
                sub.data && typeof sub.data === 'object' && !Array.isArray(sub.data)
                  ? (sub.data as Record<string, unknown>)
                  : {};
              const row = [
                sub.id,
                sub.createdAt ?? '',
                sub.status ?? '',
                ...Array.from(dataKeys).map((k) => subData[k] ?? ''),
              ];
              lines.push(row.map((v) => escapeCsvCell(v)).join(','));
            }
            return new Response(lines.join('\n'), {
              status: 200,
              headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="form-${second}-submissions.csv"`,
              },
            });
          }

          const listQuery = parseListQuery(url);
          delete listQuery.status;
          const result = await cms.find(
            'form_submissions',
            { ...listQuery, where: baseWhere, sort: listQuery.sort ?? '-createdAt' },
            { req: reqCtx },
          );
          return jsonResponse(result);
        }

        if (
          second &&
          third === 'submissions' &&
          fourth &&
          segments.length === 4
        ) {
          const existing = await cms.findById('form_submissions', fourth, {
            req: reqCtx,
          });
          if (!existing || existing.formId !== second) {
            throw new NotFoundError(`Submission "${fourth}" not found.`);
          }
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const nextStatus = String(body.status ?? '');
            if (!['unread', 'read', 'archived'].includes(nextStatus)) {
              throw new ValidationError([
                {
                  path: 'status',
                  message: 'Status must be "unread", "read", or "archived".',
                },
              ]);
            }
            const updated = await cms.update(
              'form_submissions',
              fourth,
              { status: nextStatus },
              { req: reqCtx },
            );
            return jsonResponse(updated);
          }
          if (method === 'DELETE') {
            const deleted = await cms.delete('form_submissions', fourth, {
              req: reqCtx,
            });
            return jsonResponse({ deleted });
          }
        }
      }

      // SEO URL Redirects
      if (first === 'redirects') {
        if (method === 'GET' && second === 'resolve' && segments.length === 2) {
          const rawPath = url.searchParams.get('path');
          if (!rawPath || !rawPath.trim()) {
            throw new ValidationError([
              { path: 'path', message: 'Query parameter "path" is required.' },
            ]);
          }
          const trackHit = url.searchParams.get('track') !== 'false';
          const resolved = await cms.resolveRedirect(rawPath, { trackHit });
          return jsonResponse(resolved);
        }

        await requireSystemPermission(cms, reqCtx, 'redirects');

        const validateRedirectFields = (fromPath: string, toUrl: string) => {
          const trimmedTo = validateSafeRedirectUrl(toUrl);
          if (
            trimmedTo.startsWith('/') &&
            normalizeRedirectPath(trimmedTo) === fromPath
          ) {
            throw new ValidationError([
              {
                path: 'toUrl',
                message: 'Redirect loop detected: destination matches source path.',
              },
            ]);
          }
          return trimmedTo;
        };

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find('redirects', parseListQuery(url), {
            req: reqCtx,
          });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const fromPath = normalizeRedirectPath(String(body.fromPath ?? ''));
          const toUrl = validateRedirectFields(
            fromPath,
            String(body.toUrl ?? ''),
          );
          const created = await cms.create(
            'redirects',
            {
              ...body,
              fromPath,
              toUrl,
              statusCode: String(body.statusCode ?? '301') === '302' ? '302' : '301',
              hitCount: 0,
            },
            { req: reqCtx },
          );
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const existing = await cms.findById('redirects', second, {
              req: reqCtx,
            });
            if (!existing) {
              throw new NotFoundError(`Redirect "${second}" not found.`);
            }
            const body = await readJsonBody(request);
            const nextFrom =
              body.fromPath !== undefined
                ? normalizeRedirectPath(String(body.fromPath))
                : String(existing.fromPath ?? '/');
            const nextTo = validateRedirectFields(
              nextFrom,
              body.toUrl !== undefined
                ? String(body.toUrl)
                : String(existing.toUrl ?? ''),
            );
            const patch: Record<string, unknown> = {
              ...body,
              fromPath: nextFrom,
              toUrl: nextTo,
            };
            if (body.statusCode !== undefined) {
              patch.statusCode = String(body.statusCode) === '302' ? '302' : '301';
            }
            const updated = await cms.update('redirects', second, patch, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            const deleted = await cms.delete('redirects', second, {
              req: reqCtx,
            });
            return jsonResponse({ deleted });
          }
        }
      }

      // Dynamic Content-Type Builder (Schema Studio)
      if (first === 'content-types') {
        await requireSystemPermission(cms, reqCtx, 'content_types');

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.listContentTypes({ req: reqCtx });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const created = await cms.createContentType(body, { req: reqCtx });
          return jsonResponse(created, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const updated = await cms.updateContentType(second, body, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            const deleted = await cms.deleteContentType(second, {
              req: reqCtx,
            });
            return jsonResponse({ deleted });
          }
        }
      }

      // System Diagnostics & Full JSON Backup / Restore
      if (first === 'system') {
        await requireSystemPermission(cms, reqCtx, 'system');

        if (
          method === 'GET' &&
          second === 'diagnostics' &&
          segments.length === 2
        ) {
          const summary = await cms.getSystemDiagnostics({ req: reqCtx });
          return jsonResponse(summary);
        }

        if (
          method === 'GET' &&
          second === 'backup' &&
          segments.length === 2
        ) {
          const snapshot = await cms.exportFullBackup({ req: reqCtx });
          const dateTag = new Date().toISOString().slice(0, 10);
          return new Response(JSON.stringify(snapshot, null, 2), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Disposition': `attachment; filename="rvcms-backup-${dateTag}.json"`,
              'Cache-Control': 'no-store',
            },
          });
        }

        if (
          method === 'POST' &&
          second === 'restore' &&
          segments.length === 2
        ) {
          const body = await readJsonBody(request, MAX_BULK_JSON_BYTES);
          const snapshot =
            body.snapshot && typeof body.snapshot === 'object'
              ? (body.snapshot as Record<string, unknown>)
              : body;
          const dryRun = body.dryRun === true;
          const result = await cms.restoreFullBackup(snapshot, {
            req: reqCtx,
            dryRun,
          });
          return jsonResponse(result);
        }
      }

      // Admin theme & appearance persistence route (stored in database)
      if (
        (method === 'PATCH' || method === 'PUT') &&
        first === 'theme' &&
        segments.length === 1
      ) {
        await requireSystemPermission(cms, reqCtx, 'theme');
        if (!cms.config.admin.theme.allowUserSwitch) {
          throw new ForbiddenError('Theme switching is disabled in config.');
        }
        const body = await readJsonBody(request);
        const result = await cms.updateAdminAppearance(
          {
            ...(typeof body.theme === 'string' ? { theme: body.theme } : {}),
            ...(body.customization &&
            typeof body.customization === 'object' &&
            !Array.isArray(body.customization)
              ? {
                  customization: body.customization as AdminThemeCustomization,
                }
              : {}),
            ...(body.resetCustomization === true
              ? { resetCustomization: true }
              : {}),
          },
          reqCtx,
        );
        return jsonResponse(result);
      }

      // Public site theme gallery & per-theme customizer routes (WordPress-style Themes)
      if (first === 'site-themes') {
        if (method === 'GET' && segments.length === 1) {
          const canPreview =
            reqCtx.user !== null &&
            (reqCtx.user.role === 'admin' || reqCtx.user.role === 'editor');
          const requestedPreview = canPreview
            ? url.searchParams.get('theme')?.trim() || undefined
            : undefined;
          const [state, resolved] = await Promise.all([
            cms.getSiteThemeState(),
            cms.getResolvedSiteTheme(requestedPreview),
          ]);
          return jsonResponse({
            themes: cms.listSiteThemes(),
            ...state,
            resolved,
          });
        }

        if (
          method === 'GET' &&
          second === 'export' &&
          segments.length === 2
        ) {
          await requireSystemPermission(cms, reqCtx, 'theme');
          const themeId = url.searchParams.get('theme')?.trim() || undefined;
          const preset = await cms.exportSiteThemePreset(themeId);
          return jsonResponse(preset, 200, { 'Cache-Control': 'no-store' });
        }

        if (
          (method === 'PATCH' || method === 'PUT') &&
          segments.length === 1
        ) {
          await requireSystemPermission(cms, reqCtx, 'theme');
          const body = await readJsonBody(request);
          const state = await cms.updateSiteTheme(
            {
              ...(typeof body.activeThemeId === 'string'
                ? { activeThemeId: body.activeThemeId }
                : {}),
              ...(typeof body.themeId === 'string'
                ? { themeId: body.themeId }
                : {}),
              ...(body.customization &&
              typeof body.customization === 'object' &&
              !Array.isArray(body.customization)
                ? {
                    customization: body.customization as SiteThemeCustomization,
                  }
                : {}),
              ...(body.resetCustomization === true
                ? { resetCustomization: true }
                : {}),
              ...(body.resetAll === true ? { resetAll: true } : {}),
            },
            reqCtx,
          );
          const resolved = await cms.getResolvedSiteTheme();
          await safeRevalidateSiteLayout();
          return jsonResponse({
            themes: cms.listSiteThemes(),
            ...state,
            resolved,
          });
        }

        if (
          method === 'POST' &&
          second === 'import' &&
          segments.length === 2
        ) {
          await requireSystemPermission(cms, reqCtx, 'theme');
          const body = await readJsonBody(request);
          const state = await cms.importSiteThemePreset(body, reqCtx);
          const resolved = await cms.getResolvedSiteTheme();
          await safeRevalidateSiteLayout();
          return jsonResponse({
            themes: cms.listSiteThemes(),
            ...state,
            resolved,
          });
        }
      }

      // Auth routes
      if (first === 'auth' && segments.length === 2) {
        if (method === 'POST' && second === 'setup') {
          const body = await readJsonBody(request);
          const result = await cms.auth.setupFirstAdmin({
            email: String(body.email ?? ''),
            password: String(body.password ?? ''),
            name: typeof body.name === 'string' ? body.name : undefined,
          });
          return jsonResponse(
            { user: result.user, expiresAt: result.expiresAt },
            201,
            {
              'Set-Cookie': serializeSessionCookie(
                cookieName,
                result.sessionToken,
                cms.config.auth.sessionTtlSeconds,
                { secure },
              ),
            },
          );
        }

        if (method === 'POST' && second === 'login') {
          const body = await readJsonBody(request);
          const email = String(body.email ?? '').trim().toLowerCase();
          const clientIp = getClientIp(request, trustProxy);
          if (rateLimitEnabled) {
            const ipRes = loginLimiter.check(`ip:${clientIp}:${email}`);
            if (!ipRes.allowed) {
              throw new TooManyRequestsError(
                'Too many login attempts. Please try again later.',
                ipRes.retryAfterSeconds,
              );
            }
            const acctRes = loginLimiter.check(`acct:${email}`);
            if (!acctRes.allowed) {
              throw new TooManyRequestsError(
                'Too many login attempts. Please try again later.',
                acctRes.retryAfterSeconds,
              );
            }
          }
          const result = await cms.auth.login({
            email: String(body.email ?? ''),
            password: String(body.password ?? ''),
            totpCode:
              typeof body.totpCode === 'string' ? body.totpCode : undefined,
            userAgent: request.headers.get('user-agent') ?? undefined,
            ipAddress: clientIp === 'direct' ? undefined : clientIp,
          });
          return jsonResponse(
            { user: result.user, expiresAt: result.expiresAt },
            200,
            {
              'Set-Cookie': serializeSessionCookie(
                cookieName,
                result.sessionToken,
                cms.config.auth.sessionTtlSeconds,
                { secure },
              ),
            },
          );
        }

        if (method === 'POST' && second === 'logout') {
          if (credentials.sessionToken) {
            await cms.auth.logout(credentials.sessionToken);
          }
          return jsonResponse(
            { ok: true },
            200,
            { 'Set-Cookie': serializeClearCookie(cookieName, { secure }) },
          );
        }

        if (method === 'GET' && second === 'me') {
          const [needsSetup, permissions] = await Promise.all([
            cms.auth.hasUsers().then((has) => !has),
            reqCtx.user ? cms.getUserPermissions(reqCtx) : Promise.resolve(undefined),
          ]);
          return jsonResponse({ user: reqCtx.user, needsSetup, permissions });
        }

        if (method === 'POST' && second === 'forgot-password') {
          const body = await readJsonBody(request);
          const email = String(body.email ?? '').trim().toLowerCase();
          if (rateLimitEnabled) {
            const limitRes = forgotLimiter.check(
              `${getClientIp(request, trustProxy)}:${email}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many password reset requests. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const resetUrlBase = `${url.origin}${cms.config.admin.basePath}/reset-password`;
          await cms.auth.requestPasswordReset({
            email: String(body.email ?? ''),
            resetUrlBase,
          });
          return jsonResponse({
            ok: true,
            emailConfigured: cms.email.isConfigured(),
          });
        }

        if (method === 'POST' && second === 'reset-password') {
          if (rateLimitEnabled) {
            const limitRes = authMutationLimiter.check(
              `reset:${getClientIp(request, trustProxy)}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many password reset attempts. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const body = await readJsonBody(request);
          await cms.auth.resetPassword({
            token: String(body.token ?? ''),
            newPassword: String(body.password ?? body.newPassword ?? ''),
          });
          return jsonResponse({ ok: true });
        }

        if (method === 'POST' && second === 'change-password') {
          if (!reqCtx.user) {
            throw new UnauthorizedError();
          }
          if (rateLimitEnabled) {
            const limitRes = authMutationLimiter.check(
              `changepw:${reqCtx.user.id}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many password change attempts. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const body = await readJsonBody(request);
          await cms.auth.changePassword({
            userId: reqCtx.user.id,
            currentPassword: String(body.currentPassword ?? ''),
            newPassword: String(body.newPassword ?? ''),
          });
          return jsonResponse({ ok: true });
        }
      }

      if (first === 'auth' && second === 'sessions') {
        if (!reqCtx.user) {
          throw new UnauthorizedError();
        }
        if (method === 'GET' && segments.length === 2) {
          const sessions = await cms.auth.listUserSessions(
            reqCtx.user.id,
            credentials.sessionToken,
          );
          return jsonResponse({ sessions });
        }
        if (
          method === 'POST' &&
          third === 'revoke-others' &&
          segments.length === 3
        ) {
          if (!credentials.sessionToken) {
            throw new UnauthorizedError('Active session cookie required');
          }
          const res = await cms.auth.revokeOtherSessions(
            reqCtx.user.id,
            credentials.sessionToken,
          );
          return jsonResponse(res);
        }
        if (method === 'DELETE' && third && segments.length === 3) {
          const revoked = await cms.auth.revokeSession(reqCtx.user.id, third);
          return jsonResponse({ revoked });
        }
      }

      if (first === 'auth' && second === '2fa') {
        if (!reqCtx.user) {
          throw new UnauthorizedError();
        }
        if (method === 'POST' && third === 'setup' && segments.length === 3) {
          const result = await cms.auth.beginTwoFactorSetup(reqCtx.user.id);
          return jsonResponse(result);
        }
        if (method === 'POST' && third === 'enable' && segments.length === 3) {
          if (rateLimitEnabled) {
            const limitRes = authMutationLimiter.check(
              `2fa-enable:${reqCtx.user.id}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many two-factor verification attempts. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const body = await readJsonBody(request);
          const result = await cms.auth.enableTwoFactor(
            reqCtx.user.id,
            String(body.secret ?? ''),
            String(body.code ?? ''),
          );
          return jsonResponse(result);
        }
        if (method === 'POST' && third === 'disable' && segments.length === 3) {
          if (rateLimitEnabled) {
            const limitRes = authMutationLimiter.check(
              `2fa-disable:${reqCtx.user.id}`,
            );
            if (!limitRes.allowed) {
              throw new TooManyRequestsError(
                'Too many two-factor disable attempts. Please try again later.',
                limitRes.retryAfterSeconds,
              );
            }
          }
          const body = await readJsonBody(request);
          const result = await cms.auth.disableTwoFactor(
            reqCtx.user.id,
            String(body.password ?? ''),
            typeof body.code === 'string' ? body.code : undefined,
          );
          return jsonResponse(result);
        }
      }

      // API keys routes
      if (first === 'api-keys') {
        await requireSystemPermission(cms, reqCtx, 'api_keys');

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find(
            'api_keys',
            parseListQuery(url),
            { req: reqCtx },
          );
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const created = await cms.auth.createApiKey({
            name: String(body.name ?? ''),
            role: typeof body.role === 'string' ? (body.role as UserRole) : undefined,
            expiresAt:
              typeof body.expiresAt === 'string' ? body.expiresAt : undefined,
          });
          return jsonResponse(created, 201);
        }

        if (method === 'DELETE' && second && segments.length === 2) {
          const revoked = await cms.auth.revokeApiKey(second);
          if (!revoked) {
            throw new NotFoundError(`API key "${second}" not found.`);
          }
          return jsonResponse({ revoked: true });
        }
      }

      // Users management routes
      if (first === 'users') {
        await requireSystemPermission(cms, reqCtx, 'users');

        if (method === 'GET' && segments.length === 1) {
          const result = await cms.find(
            'users',
            parseListQuery(url),
            { req: reqCtx },
          );
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 1) {
          const body = await readJsonBody(request);
          const role =
            typeof body.role === 'string' ? (body.role as UserRole) : 'editor';
          const user = await cms.auth.createUser({
            email: String(body.email ?? ''),
            password: String(body.password ?? ''),
            name: typeof body.name === 'string' ? body.name : undefined,
            role,
          });

          let inviteSent = false;
          if (body.sendInvite === true && cms.email.isConfigured()) {
            try {
              const loginUrl = `${url.origin}${cms.config.admin.basePath}`;
              await cms.email.sendUserInvite({
                to: user.email,
                name: user.name,
                role: user.role,
                loginUrl,
              });
              inviteSent = true;
            } catch {
              inviteSent = false;
            }
          }

          return jsonResponse({ user, inviteSent }, 201);
        }

        if (second && segments.length === 2) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const patch: Record<string, unknown> = {};
            if (typeof body.name === 'string') patch.name = body.name.trim();
            if (typeof body.role === 'string') patch.role = body.role;
            const updated = await cms.update('users', second, patch, {
              req: reqCtx,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            if (second === reqCtx.user?.id) {
              throw new ValidationError([
                { path: 'id', message: 'You cannot delete your own account.' },
              ]);
            }
            const deleted = await cms.delete('users', second, { req: reqCtx });
            return jsonResponse({ deleted });
          }
        }
      }

      // Email / SMTP routes
      if (first === 'email' && segments.length === 2) {
        await requireSystemPermission(cms, reqCtx, 'email');

        if (method === 'GET' && second === 'verify') {
          const configured = cms.email.isConfigured();
          if (!configured) {
            return jsonResponse({
              configured: false,
              ok: false,
              provider: null,
              name: null,
            });
          }
          const ok = await cms.email.verify();
          return jsonResponse({
            configured: true,
            ok,
            provider: cms.config.email?.provider ?? null,
            name: cms.config.email?.name ?? null,
          });
        }

        if (method === 'POST' && second === 'test') {
          const body = await readJsonBody(request);
          const result = await cms.email.sendTestEmail(
            String(body.to ?? ''),
            cms.config.admin.branding.title ?? 'rvcms',
          );
          return jsonResponse({
            ok: true,
            messageId: result.messageId,
            provider: cms.config.email?.provider ?? null,
          });
        }
      }

      // Collections CRUD routes
      if (first === 'collections' && second) {
        // Export JSON/CSV (must precede /:id)
        if (method === 'GET' && third === 'export' && segments.length === 3) {
          const colConfig = cms.config.collectionMap.get(second);
          if (!colConfig) {
            throw new NotFoundError(`Collection "${second}" does not exist.`);
          }
          const query = parseListQuery(url);
          if ((query.includeDeleted || query.onlyDeleted) && !reqCtx.user) {
            throw new ForbiddenError(
              'Authentication required to view deleted documents.',
            );
          }

          const allDocs: BaseDocument[] = [];
          for (let page = 1; page <= 50; page++) {
            const res = await cms.find(
              second,
              { ...query, page, limit: 100 },
              { req: reqCtx },
            );
            allDocs.push(...res.docs);
            if (!res.hasNextPage) break;
          }

          const format =
            url.searchParams.get('format')?.toLowerCase() === 'csv'
              ? 'csv'
              : 'json';
          if (format === 'csv') {
            const csv = serializeDocumentsToCsv(colConfig, allDocs);
            return new Response(csv, {
              status: 200,
              headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="${second}-export.csv"`,
              },
            });
          }

          return new Response(
            JSON.stringify(
              {
                collection: second,
                exportedAt: new Date().toISOString(),
                totalDocs: allDocs.length,
                docs: allDocs,
              },
              null,
              2,
            ),
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="${second}-export.json"`,
              },
            },
          );
        }

        // Bulk import JSON/CSV (must precede /:id)
        if (method === 'POST' && third === 'import' && segments.length === 3) {
          const colConfig = cms.config.collectionMap.get(second);
          if (!colConfig) {
            throw new NotFoundError(`Collection "${second}" does not exist.`);
          }
          const queryMode = url.searchParams.get('mode');
          let mode: 'create' | 'upsert' =
            queryMode === 'upsert' ? 'upsert' : 'create';
          const contentType = (
            request.headers.get('content-type') ?? ''
          ).toLowerCase();

          let records: Record<string, unknown>[] = [];
          if (contentType.includes('multipart/form-data')) {
            const formData = await request.formData();
            const formMode = formData.get('mode');
            if (formMode === 'upsert') mode = 'upsert';
            const fileEntry = formData.get('file');
            if (!fileEntry || typeof fileEntry === 'string') {
              throw new ValidationError([
                { path: 'file', message: 'Multipart field "file" is required' },
              ]);
            }
            const text = await fileEntry.text();
            const isCsv =
              fileEntry.name.toLowerCase().endsWith('.csv') ||
              fileEntry.type.toLowerCase().includes('csv');
            if (isCsv) {
              records = parseCsvToRecords(text, colConfig);
            } else {
              try {
                const parsed = JSON.parse(text) as unknown;
                if (Array.isArray(parsed)) {
                  records = parsed as Record<string, unknown>[];
                } else if (
                  parsed &&
                  typeof parsed === 'object' &&
                  Array.isArray((parsed as { docs?: unknown }).docs)
                ) {
                  records = (parsed as { docs: Record<string, unknown>[] }).docs;
                } else {
                  throw new Error('JSON must be an array or { docs: [...] }');
                }
              } catch (err) {
                throw new ValidationError([
                  {
                    path: 'file',
                    message:
                      err instanceof Error
                        ? `Invalid JSON file: ${err.message}`
                        : 'Invalid JSON file',
                  },
                ]);
              }
            }
          } else if (contentType.includes('text/csv')) {
            const text = await readBoundedText(request, MAX_BULK_JSON_BYTES);
            records = parseCsvToRecords(text, colConfig);
          } else {
            const rawText = await readBoundedText(request, MAX_BULK_JSON_BYTES);
            let parsed: unknown = null;
            try {
              parsed = JSON.parse(rawText);
            } catch {
              parsed = null;
            }
            if (Array.isArray(parsed)) {
              records = parsed as Record<string, unknown>[];
            } else if (parsed && typeof parsed === 'object') {
              const obj = parsed as {
                mode?: unknown;
                docs?: unknown;
                csv?: unknown;
              };
              if (obj.mode === 'upsert') mode = 'upsert';
              if (typeof obj.csv === 'string') {
                records = parseCsvToRecords(obj.csv, colConfig);
              } else if (Array.isArray(obj.docs)) {
                records = obj.docs as Record<string, unknown>[];
              } else {
                throw new ValidationError([
                  {
                    path: '',
                    message:
                      'Body must be an array, { docs: [...] }, or { csv: "..." }',
                  },
                ]);
              }
            } else {
              throw new ValidationError([
                { path: '', message: 'Invalid import request body' },
              ]);
            }
          }

          const result = await cms.importDocuments(second, records, {
            req: reqCtx,
            mode,
          });
          return jsonResponse(result, 200);
        }

        if (method === 'GET' && segments.length === 2) {
          const query = parseListQuery(url);
          if ((query.includeDeleted || query.onlyDeleted) && !reqCtx.user) {
            throw new ForbiddenError(
              'Authentication required to view deleted documents.',
            );
          }
          const result = await cms.find(second, query, { req: reqCtx });
          return jsonResponse(result);
        }

        if (method === 'POST' && segments.length === 2) {
          const body = await readJsonBody(request);
          const locale = url.searchParams.get('locale')?.trim() || undefined;
          const created = await cms.create(second, body, {
            req: reqCtx,
            locale,
          });
          return jsonResponse(created, 201);
        }

        if (third && segments.length === 3) {
          const locale = url.searchParams.get('locale')?.trim() || undefined;
          if (method === 'GET') {
            const doc = await cms.findById(second, third, {
              req: reqCtx,
              populate: parsePopulateParam(url),
              locale,
            });
            if (!doc) {
              throw new NotFoundError(
                `Document "${third}" in collection "${second}" not found.`,
              );
            }
            return jsonResponse(doc);
          }

          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const updated = await cms.update(second, third, body, {
              req: reqCtx,
              locale,
            });
            return jsonResponse(updated);
          }

          if (method === 'DELETE') {
            const force = url.searchParams.get('force') === 'true';
            const deleted = await cms.delete(second, third, {
              req: reqCtx,
              force,
            });
            return jsonResponse({ deleted });
          }
        }

        if (
          method === 'POST' &&
          third &&
          fourth === 'restore' &&
          segments.length === 4
        ) {
          const restored = await cms.restore(second, third, { req: reqCtx });
          return jsonResponse(restored);
        }

        if (
          method === 'POST' &&
          third &&
          fourth === 'duplicate' &&
          segments.length === 4
        ) {
          const cloned = await cms.duplicate(second, third, { req: reqCtx });
          return jsonResponse(cloned, 201);
        }

        if (
          method === 'GET' &&
          third &&
          fourth === 'revisions' &&
          segments.length === 4
        ) {
          const pageParam = Number(url.searchParams.get('page') ?? 1);
          const limitParam = Number(url.searchParams.get('limit') ?? 25);
          const revs = await cms.listRevisions(
            second,
            third,
            {
              page: Number.isFinite(pageParam) ? pageParam : 1,
              limit: Number.isFinite(limitParam) ? limitParam : 25,
            },
            { req: reqCtx },
          );
          return jsonResponse(revs);
        }

        if (
          method === 'POST' &&
          third &&
          fourth === 'revisions' &&
          fifth &&
          sixth === 'restore' &&
          segments.length === 6
        ) {
          const restored = await cms.restoreRevision(second, third, fifth, {
            req: reqCtx,
          });
          return jsonResponse(restored);
        }

        // Editorial Notes / Comments
        if (third && fourth === 'comments' && segments.length === 4) {
          if (method === 'GET') {
            const res = await cms.listDocumentComments(second, third, {
              req: reqCtx,
            });
            return jsonResponse(res);
          }
          if (method === 'POST') {
            const body = await readJsonBody(request);
            const created = await cms.addDocumentComment(
              second,
              third,
              String(body.body ?? ''),
              { req: reqCtx },
            );
            return jsonResponse(created, 201);
          }
        }

        if (third && fourth === 'comments' && fifth && segments.length === 5) {
          if (method === 'PATCH') {
            const body = await readJsonBody(request);
            const updated = await cms.toggleDocumentCommentResolved(
              second,
              third,
              fifth,
              Boolean(body.resolved),
              { req: reqCtx },
            );
            return jsonResponse(updated);
          }
          if (method === 'DELETE') {
            const deleted = await cms.deleteDocumentComment(
              second,
              third,
              fifth,
              { req: reqCtx },
            );
            return jsonResponse({ deleted });
          }
        }
      }

      // Globals routes
      if (first === 'globals' && second && segments.length === 2) {
        const locale = url.searchParams.get('locale')?.trim() || undefined;
        if (method === 'GET') {
          const doc = await cms.getGlobal(second, { req: reqCtx, locale });
          return jsonResponse(doc);
        }

        if (method === 'PATCH' || method === 'PUT') {
          const body = await readJsonBody(request);
          const updated = await cms.updateGlobal(second, body, {
            req: reqCtx,
            locale,
          });
          return jsonResponse(updated);
        }
      }

      // Media routes
      if (first === 'media') {
        if (method === 'POST' && second === 'upload' && segments.length === 2) {
          const formData = await request.formData();
          const fileEntry = formData.get('file');
          if (
            !fileEntry ||
            typeof fileEntry === 'string' ||
            typeof fileEntry.arrayBuffer !== 'function'
          ) {
            throw new ValidationError([
              { path: 'file', message: 'Multipart field "file" is required' },
            ]);
          }
          const buffer = Buffer.from(await fileEntry.arrayBuffer());
          const alt = formData.get('alt');
          const caption = formData.get('caption');
          const folder = formData.get('folder');

          const doc = await cms.media.upload(
            {
              filename: fileEntry.name || 'upload',
              body: buffer,
              contentType: fileEntry.type || 'application/octet-stream',
              size: buffer.byteLength,
              alt: typeof alt === 'string' ? alt : undefined,
              caption: typeof caption === 'string' ? caption : undefined,
              folder: typeof folder === 'string' ? folder : undefined,
            },
            { req: reqCtx },
          );
          return jsonResponse(doc, 201);
        }

        if (method === 'POST' && second === 'presign' && segments.length === 2) {
          const body = await readJsonBody(request);
          const presigned = await cms.media.requestPresignedUpload(
            {
              filename: String(body.filename ?? ''),
              contentType: String(body.contentType ?? 'application/octet-stream'),
              size: typeof body.size === 'number' ? body.size : undefined,
              folder: typeof body.folder === 'string' ? body.folder : undefined,
              expiresIn:
                typeof body.expiresIn === 'number' ? body.expiresIn : undefined,
            },
            { req: reqCtx },
          );
          return jsonResponse(presigned);
        }

        if (method === 'POST' && second === 'confirm' && segments.length === 2) {
          const body = await readJsonBody(request);
          const doc = await cms.media.confirmPresignedUpload(
            {
              key: String(body.key ?? ''),
              filename: String(body.filename ?? ''),
              contentType: String(body.contentType ?? 'application/octet-stream'),
              size: typeof body.size === 'number' ? body.size : 0,
              width: typeof body.width === 'number' ? body.width : undefined,
              height: typeof body.height === 'number' ? body.height : undefined,
              alt: typeof body.alt === 'string' ? body.alt : undefined,
              caption: typeof body.caption === 'string' ? body.caption : undefined,
            },
            { req: reqCtx },
          );
          return jsonResponse(doc, 201);
        }

        if (method === 'GET' && second === 'file' && segments.length >= 3) {
          const key = validateSafeKeySegments(segments.slice(2));
          const storage = cms.storage;

          if (storage.getStream) {
            const exists = await storage.exists(key);
            if (!exists) {
              throw new NotFoundError(`File "${key}" not found.`);
            }
            const stream = await storage.getStream(key);
            const mediaDoc = await cms.db.findOne('media', {
              key: { equals: key },
            });
            const contentType =
              typeof mediaDoc?.mimeType === 'string'
                ? mediaDoc.mimeType
                : 'application/octet-stream';
            const headers: Record<string, string> = {
              'Content-Type': contentType,
              'Cache-Control': 'public, max-age=31536000, immutable',
              'X-Content-Type-Options': 'nosniff',
              'Content-Security-Policy': "default-src 'none'; sandbox",
            };
            if (!isInlineSafeMediaMime(contentType)) {
              const rawName =
                typeof mediaDoc?.filename === 'string'
                  ? mediaDoc.filename
                  : key;
              headers['Content-Disposition'] =
                `attachment; filename="${sanitizeDownloadFilename(rawName)}"`;
            }
            return new Response(stream, {
              status: 200,
              headers,
            });
          }

          const targetUrl = validateSafeRedirectUrl(await storage.getUrl(key));
          return Response.redirect(targetUrl, 302);
        }

        if (
          method === 'GET' &&
          second &&
          third === 'usages' &&
          segments.length === 3
        ) {
          const usages = await cms.findMediaUsages(second, { req: reqCtx });
          return jsonResponse({ usages });
        }

        if (method === 'DELETE' && second && segments.length === 2) {
          const deleted = await cms.media.deleteMedia(second, { req: reqCtx });
          return jsonResponse({ deleted });
        }
      }

      // Custom plugin routes (/api/cms/plugins/<pluginName>/...)
      if (first === 'plugins' && second) {
        const plugin = cms.config.plugins.find((p) => p.name === second);
        if (!plugin || !plugin.routes || plugin.routes.length === 0) {
          throw new NotFoundError(`Plugin "${second}" not found.`);
        }
        const matched = matchPluginRoute(
          plugin.routes,
          method,
          segments.slice(2),
        );
        if (!matched) {
          throw new NotFoundError(
            `Plugin route ${method} /${segments.join('/')} not found.`,
          );
        }
        if (matched.route.requireAdmin) {
          if (!reqCtx.user) {
            throw new UnauthorizedError(
              'Authentication required for this plugin route.',
            );
          }
          if (reqCtx.user.role !== 'admin') {
            throw new ForbiddenError(
              'Admin privileges required for this plugin route.',
            );
          }
        } else if (matched.route.requireAuth && !reqCtx.user) {
          throw new UnauthorizedError(
            'Authentication required for this plugin route.',
          );
        }

        return await matched.route.handler({
          cms,
          req: reqCtx,
          request,
          url,
          method,
          params: matched.params,
        });
      }

      throw new NotFoundError(
        `Route ${method} /${segments.join('/')} not found.`,
      );
    } catch (error) {
      return errorResponse(error);
    }
  };

  return {
    GET: (req, ctx) => dispatch('GET', req, ctx),
    POST: (req, ctx) => dispatch('POST', req, ctx),
    PATCH: (req, ctx) => dispatch('PATCH', req, ctx),
    PUT: (req, ctx) => dispatch('PUT', req, ctx),
    DELETE: (req, ctx) => dispatch('DELETE', req, ctx),
  };
}
