# API & Security

`rvcms` exposes both a type-safe **Local API** (for Server Components, Route Handlers, and scripts) and a full **REST API** mounted at `/api/cms/[...slug]`.

## Local API (`getCMS()`)

`createLocalCMS()` caches the initialized `RVCMS` instance on `globalThis` (safe for Next.js HMR and automatically invalidates stale instances after rebuilds).

```ts
import { getCMS } from '@/cms/rvcms.config';

const cms = await getCMS();

// Query published posts with auto-populated media & relation in Indonesian
const posts = await cms.find(
  'posts',
  {
    status: 'published',
    where: {
      and: [
        { featured: { equals: true } },
        { views: { gte: 10 } },
      ],
    },
    sort: '-createdAt',
    page: 1,
    limit: 10,
    search: 'nextjs',
    populate: ['coverImage', 'category'], // or true for all relations/media
    locale: 'id',                         // or 'all' for full locale maps
  },
  { req: { user: null } },
);

// Single document
const post = await cms.findById('posts', id, {
  req: { user: null },
  populate: true,
  locale: 'en',
});

// Create / Update / Soft-Delete / Restore / Hard-Delete
const created = await cms.create('posts', { title: 'Hello' }, { req, locale: 'en' });
const updated = await cms.update('posts', created.id, { title: 'Halo' }, { req, locale: 'id' });
await cms.delete('posts', created.id, { req });                  // Soft delete if softDelete: true
const restored = await cms.restore('posts', created.id, { req });
await cms.delete('posts', created.id, { req, force: true });     // Permanent delete

// Duplicate as draft (handles unique slug/text collisions)
const cloned = await cms.duplicate('posts', created.id, { req });

// Revisions
const revs = await cms.listRevisions('posts', created.id, { page: 1, limit: 25 }, { req });
await cms.restoreRevision('posts', created.id, revs.docs[0]!.id, { req });

// Bulk Import
const summary = await cms.importDocuments('posts', [{ title: 'A', slug: 'a' }], {
  req,
  mode: 'upsert', // 'create' | 'upsert'
});

// Scheduled Publishing
const sched = await cms.publishDueScheduled({ req });

// Globals
const settings = await cms.getGlobal('site_settings', { req, locale: 'en' });
await cms.updateGlobal('site_settings', { siteName: 'rvcms' }, { req });

// Active theme (DB-persisted)
const themeKey = await cms.getActiveTheme();
await cms.setActiveTheme('dark', req);
```

## Query AST (`WhereClause`)

All database adapters implement the same 12 operators plus logical grouping and JSON dot-paths:

- **Logical**: `and: WhereClause[]`, `or: WhereClause[]`
- **Comparison**: `equals`, `not_equals`, `gt`, `gte`, `lt`, `lte`
- **String / Array**: `contains`, `starts_with`, `ends_with`
- **Set**: `in`, `not_in`
- **Nullability**: `exists` (`true` \| `false`)
- **Nested JSON path**: `{ 'meta.author': { equals: 'Ricko' } }`

## REST API Reference (`/api/cms`)

### System & Discovery

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ ok, db, storage, email }` |
| `GET` | `/schema` | Public | Public schema summary, active DB theme, `admin.customization`, `needsSetup`, localization |
| `GET` | `/openapi.json` | Public | Auto-generated OpenAPI 3.1.0 JSON spec |
| `PATCH` / `PUT` | `/theme` | Dynamic (`theme`) | Persists `{ theme?, customization?, resetCustomization? }` in DB and returns `{ activeTheme, customization }` |
| `GET` | `/activity` | Admin | Paginated `audit_logs` trail |
| `GET` | `/search` | Authenticated | Global live search across collections & media (`?q=&limit=`) |
| `POST` | `/analytics/track` | Public (rate-limited) | Records cookieless pageview beacon (`202`) |
| `GET` | `/analytics/summary` | Authenticated | Aggregated analytics summary (`?days=7\|14\|30`) |
| `GET` | `/system/diagnostics` | Dynamic (`system`) | Runtime, DB, storage, and collection counts |
| `GET` | `/system/backup` | Dynamic (`system`) | Exports full JSON backup (excludes auth secrets/users) |
| `POST` | `/system/restore` | Dynamic (`system`) | Restores JSON backup (`{ snapshot, dryRun }`) |
| `POST` | `/publish-scheduled` | Editor / Admin | Publishes all due scheduled drafts |

### Authentication, Sessions, 2FA & Users

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/setup` | Public (1st run) | Creates initial `admin` account and session cookie |
| `POST` | `/auth/login` | Public (rate-limited) | Signs in (`email`, `password`, optional `totpCode`) and sets HTTP-only cookie; returns `TWO_FACTOR_REQUIRED` (`401`) when 2FA is active |
| `POST` | `/auth/logout` | Session | Deletes session and clears cookie |
| `GET` | `/auth/me` | Public | Returns `{ user, needsSetup, permissions }` |
| `POST` | `/auth/forgot-password` | Public (rate-limited) | Requests password reset email; returns `{ ok, emailConfigured }` (anti-enumeration, no `sent` leak) |
| `POST` | `/auth/reset-password` | Public (rate-limited) | Consumes one-time reset token and invalidates old sessions |
| `POST` | `/auth/change-password` | Authenticated (rate-limited) | Changes current user's password |
| `GET` | `/auth/sessions` | Authenticated | Lists active non-expired sessions for the current user |
| `DELETE` | `/auth/sessions/:id` | Authenticated | Revokes a specific session owned by the current user |
| `POST` | `/auth/sessions/revoke-others` | Authenticated | Signs out all devices except the current session |
| `POST` | `/auth/2fa/setup` | Authenticated | Generates a new Base32 TOTP secret and `otpauth://` URI |
| `POST` | `/auth/2fa/enable` | Authenticated (rate-limited) | Verifies a 6-digit TOTP code and enables 2FA |
| `POST` | `/auth/2fa/disable` | Authenticated (rate-limited) | Disables 2FA after confirming password + 6-digit code |
| `GET` / `POST` | `/users` | Admin | List or create users (optional `sendInvite: true`) |
| `PATCH` / `DELETE` | `/users/:id` | Admin | Update role/name or delete user (blocks self-delete) |
| `GET` / `POST` | `/api-keys` | Admin | List or issue headless Bearer API keys |
| `DELETE` | `/api-keys/:id` | Admin | Revoke API key |

### Collections & Globals

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/collections/:slug` | Query params: `page`, `limit`, `sort`, `search`, `status`, `where` (JSON), `populate`, `locale`, `includeDeleted`, `onlyDeleted` |
| `POST` | `/collections/:slug` | Create document (`?locale=` optional) |
| `GET` | `/collections/:slug/:id` | Get document (`?populate=`, `?locale=`) |
| `PATCH` | `/collections/:slug/:id` | Update document (`?locale=`) |
| `DELETE` | `/collections/:slug/:id` | Soft delete (if enabled) or hard delete (`?force=true`) |
| `POST` | `/collections/:slug/:id/restore` | Restore soft-deleted document |
| `POST` | `/collections/:slug/:id/duplicate` | Clone document as draft |
| `GET` | `/collections/:slug/:id/revisions` | Paginated revision history |
| `POST` | `/collections/:slug/:id/revisions/:revId/restore` | Restore document to revision snapshot |
| `GET` | `/collections/:slug/:id/comments` | List editorial review notes on a document |
| `POST` | `/collections/:slug/:id/comments` | Add an editorial review note |
| `GET` | `/collections/:slug/export?format=json\|csv` | Download filtered documents as JSON or CSV |
| `POST` | `/collections/:slug/import?mode=create\|upsert` | Bulk import (`multipart/form-data`, `text/csv`, or JSON) |
| `GET` / `PATCH` / `PUT` | `/globals/:slug` | Read or update global singleton (`?locale=`) |

### Media, Growth, Schema Studio, Webhooks & Email

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/media/upload` | Editor / Admin | Multipart server-proxied file upload |
| `POST` | `/media/presign` | Editor / Admin | Request S3/R2 SigV4 presigned `PUT` URL |
| `POST` | `/media/confirm` | Editor / Admin | Confirm presigned upload and create `media` record |
| `GET` | `/media/file/*key` | Public | Streams file from storage (or redirects to public URL) |
| `GET` | `/media/:id/usages` | Dynamic (`media`) | Lists collections & globals referencing a media asset |
| `DELETE` | `/media/:id` | Editor / Admin | Deletes media record and storage object |
| `GET` / `POST` / `PATCH` / `DELETE` | `/content-types` | Dynamic (`content_types`) | Manage dynamic collections and sync SQL tables |
| `GET` / `POST` / `PATCH` / `DELETE` | `/forms` | Dynamic (`forms`) | Manage dynamic forms |
| `GET` | `/forms/:slug/public` | Public | Public form schema definition (active forms only) |
| `POST` | `/forms/:slug/submit` | Public (rate-limited) | Submits form entry (honeypot + validation + analytics) |
| `GET` | `/forms/:id/submissions` | Dynamic (`forms`) | Lists form submissions |
| `GET` / `POST` / `PATCH` / `DELETE` | `/redirects` | Dynamic (`redirects`) | Manage 301/302 URL redirect rules |
| `GET` | `/redirects/resolve?path=...` | Public | Resolves active redirect and increments `hitCount` |
| `GET` / `POST` | `/roles` | Dynamic (`roles`) | List or create custom roles with permission matrices |
| `PATCH` / `DELETE` | `/roles/:id` | Dynamic (`roles`) | Update role or delete non-system role (`admin`/system roles protected) |
| `GET` | `/menus/resolve` | Public / Auth | Resolves active `admin` or `frontend` menus filtered by user role & permissions |
| `POST` | `/menus/:id/sync` | Dynamic (`menus`) | Syncs missing schema items into an existing menu |
| `POST` | `/menus/seed-defaults` | Dynamic (`menus`) | Seeds default `admin-sidebar` and `main-navbar` menus |
| `GET` / `POST` | `/menus` | Dynamic (`menus`) | List or create dynamic menus |
| `PATCH` / `DELETE` | `/menus/:id` | Dynamic (`menus`) | Update or delete dynamic menus |
| `GET` / `POST` | `/webhooks` | Dynamic (`webhooks`) | List or create dynamic webhooks |
| `PATCH` / `DELETE` | `/webhooks/:id` | Dynamic (`webhooks`) | Update or delete webhook |
| `POST` | `/webhooks/:id/test` | Dynamic (`webhooks`) | Sends signed `webhook.ping` test delivery |
| `GET` | `/email/verify` | Dynamic (`email`) | Verifies email adapter connectivity |
| `POST` | `/email/test` | Dynamic (`email`) | Sends a test email (`{ to }`) |

## Headless SDK (`@rvcms/client`)

Query any `rvcms` instance from external apps, mobile backends, or scripts with zero runtime dependencies (pure Web `fetch`):

```ts
import { createRVCMSClient } from '@rvcms/client';

const client = createRVCMSClient({
  baseUrl: 'https://cms.example.com/api/cms',
  apiKey: process.env.RVCMS_API_KEY,
});

const posts = await client.collections.find('posts', {
  status: 'published',
  locale: 'id',
  populate: ['coverImage', 'category'],
});
```

## Authentication & RBAC

- **Session Cookie**: HTTP-only, `SameSite=Lax`, `Secure` on HTTPS, stored as SHA-256 hash in `sessions`.
- **API Keys**: Sent via `Authorization: Bearer <rawKey>` (hashed in `api_keys`, revocable, updates `lastUsedAt`).
- **Password Hashing**: `scrypt` with random per-user salt and timing-safe comparison.
- **Row-Level Access**: Every access function returns `boolean | WhereClause`:

```ts
access: {
  read: ({ req }) => {
    if (!req.user) return { status: { equals: 'published' } };
    if (req.user.role === 'admin') return true;
    return { ownerId: { equals: req.user.id } };
  },
}
```

## Admin Appearance API

Manage Admin UI theme presets and appearance overrides separately from public `site_settings`:

```ts
const state = await cms.getAdminAppearance();
// { activeTheme: 'light', customization: { primaryColor: '#4f46e5', ... } }

await cms.updateAdminAppearance(
  {
    theme: 'dark',
    customization: {
      primaryColor: '#4f46e5',
      borderRadius: 12,
      siderBg: '#101418',
      headerBg: '#151b23',
      brandTitle: 'Acme Studio',
      brandLogo: '/api/cms/media/file/logo.png',
    },
  },
  reqCtx,
);

// Clear custom overrides while preserving activeTheme:
await cms.updateAdminAppearance({ resetCustomization: true }, reqCtx);
```

All color fields require valid hex codes (`#rgb` or `#rrggbb`), `borderRadius` must be an integer in `0..20`, and `brandLogo` only accepts relative `/` paths (not `//` or `/\`) or `http(s)://` URLs.

## Multi-Tenant Route Handlers & Media Quotas (`v0.5.0`)

### Request-Aware Multi-Tenant Routing (`@rvcms/next`)

Pass a request-aware factory to `createRVCMSRouteHandlers()` to isolate databases, storage prefixes, or themes per tenant (e.g. by subdomain, header, or host):

```ts
export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(
  async (request: Request) => resolveTenantCMS(request),
);
```

### Media Storage Quotas (`@rvcms/core`)

Configure upload caps and custom quota hooks directly on `defineConfig()`:

```ts
media: {
  maxFileSize: 10 * 1024 * 1024,       // 10 MB per file
  maxTotalBytes: 500 * 1024 * 1024,    // 500 MB per instance/tenant
  checkQuota: async ({ incomingBytes, currentBytes, currentAssetCount, filename, contentType, req }) => {
    // Return { allowed: false, reason: '...' } to block with 413 STORAGE_QUOTA_EXCEEDED
    return { allowed: currentBytes + incomingBytes <= 500 * 1024 * 1024 };
  },
}
```

Quotas are enforced across `upload()`, `requestPresignedUpload()`, and `confirmPresignedUpload()` (`413 STORAGE_QUOTA_EXCEEDED`), and current usage can be queried with `await cms.media.getStorageUsage()`.

## Rate Limiting, CSRF & Security Hardening

Configure directly on `createRVCMSRouteHandlers`:

```ts
export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS, {
  trustProxy: false, // Set true ONLY behind a trusted reverse proxy
  rateLimit: {
    enabled: true,
    loginMax: 10,
    loginWindowMs: 15 * 60 * 1000,
    forgotMax: 5,
    forgotWindowMs: 15 * 60 * 1000,
    authMutationMax: 10, // reset-password, change-password, 2fa/enable, 2fa/disable
    authMutationWindowMs: 15 * 60 * 1000,
    formSubmitMax: 15,
    formSubmitWindowMs: 15 * 60 * 1000,
    analyticsMax: 120,
    analyticsWindowMs: 60 * 1000,
  },
  csrf: {
    enabled: true,
    allowedOrigins: ['https://admin.example.com'],
    requireOrigin: false, // Optional strict mode requiring Origin/Referer on cookie mutations
  },
});
```

- **Rate Limiting & Anti-Spoofing**: Exceeded limits return **`429 Too Many Requests`** with `Retry-After`. `login` enforces both per-IP and per-account buckets. `X-Forwarded-For`, `X-Real-IP`, and `X-Forwarded-Host` are **ignored unless `trustProxy: true`**.
- **CSRF Protection**: Cookie-authenticated state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) verify `Sec-Fetch-Site` (blocking `cross-site` and mismatched `same-site`), `Origin`, and `Referer`; `Bearer` API key requests bypass CSRF checks for headless/server-to-server integrations.
- **Webhook SSRF Protection**: Dynamic webhooks validate targets with `validateWebhookUrl()` and `assertPublicWebhookDns()`, block non-`http(s)` schemes, credentials in URLs, `localhost`, `.local`, `.internal`, cloud metadata (`169.254.169.254`), and private/loopback/reserved IPv4 & IPv6 ranges (including IPv4-mapped `::ffff:*`), and set `redirect: 'error'`. Set `allowPrivateWebhookUrls: true` in `defineConfig()` only for trusted local development.
- **Media Stored XSS Protection**: `MediaService` blocks active content types and extensions by default (`text/html`, `application/xhtml+xml`, `javascript`, `xml`, `.html`, `.htm`, `.js`, `.php`, etc.; opt-in via `allowDangerousMimeTypes`). `GET /api/cms/media/file/*` always sets `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`, and forces `Content-Disposition: attachment` for non-inline-safe MIME types (including `image/svg+xml`).
- **RBAC & Redirect Safety**: `analytics_events.delete` is restricted to `admin`; `document_comments` `update`/`delete` are restricted to `admin` or the comment's author (`authorId`). Redirect targets, proxy middleware, and Draft Preview routes enforce `validateSafeRedirectUrl()` / `sanitizeRelativeRedirect()` to block `javascript:`, `data:`, `//evil.com`, and `/\evil.com`.

## Verifying Webhook Signatures

Dynamic webhooks and code-based `createWebhookHooks()` sign the raw JSON body with HMAC-SHA256 in the `X-RVCMS-Signature` header (`sha256=<hex>`):

```ts
import { verifyWebhookSignature } from '@rvcms/core';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-rvcms-signature') ?? '';
  const ok = verifyWebhookSignature(rawBody, signature, process.env.WEBHOOK_SECRET!);
  if (!ok) {
    return new Response('Invalid signature', { status: 401 });
  }
  const event = JSON.parse(rawBody);
  return Response.json({ received: event.event });
}
```
