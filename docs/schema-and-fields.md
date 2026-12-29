# Schema & Fields

`rvcms` is code-first: your collections, globals, validation rules, RBAC policies, hooks, and localization settings live in `rvcms.config.ts`.

## Root Configuration (`RVCMSConfig`)

Use `defineConfig()` from `@rvcms/core` (or return `RVCMSConfig` from a factory function passed to `createLocalCMS()`):

```ts
import { defineConfig } from '@rvcms/core';

export default defineConfig({
  db,                      // Required DatabaseAdapter
  storage,                 // Optional StorageAdapter
  email,                   // Optional EmailAdapter
  collections: [],         // User-defined collections
  globals: [],             // Singleton documents (e.g. site_settings)
  localization: { ... },   // Optional multi-language configuration
  auditLog: true,          // Defaults to true (writes to audit_logs)
  webhookFetch: fetch,     // Optional custom fetch for dynamic webhooks
  admin: {
    basePath: '/admin',
    branding: { title: 'rvcms' },
    theme: {
      defaultTheme: 'light',
      allowUserSwitch: true,
      presets: { ... },
    },
  },
  auth: {
    cookieName: 'rvcms_session',
    sessionTtlSeconds: 60 * 60 * 24 * 7, // 7 days
  },
});
```

## Built-In System Collections

Automatically registered alongside your collections:

| Slug | Purpose | Admin UI |
| --- | --- | --- |
| `users` | Accounts & roles (`admin`, `editor`, `viewer`) | `/admin/users` |
| `sessions` | Hashed session tokens | Hidden |
| `media` | Uploaded asset metadata | `/admin/media` |
| `api_keys` | Hashed headless API keys | `/admin/api-keys` |
| `password_resets` | One-time password reset tokens | Hidden |
| `audit_logs` | Immutable trail of content & auth events | `/admin/activity` |
| `revisions` | Version snapshots for collections with `versions` | History Drawer |
| `webhooks` | Dynamic HMAC-SHA256 webhook definitions | `/admin/webhooks` |
| `roles` | Dynamic roles and granular CRUD/system permission matrices | `/admin/roles` |
| `menus` | Dynamic Admin Sidebar & Frontend Navigation trees | `/admin/menus` |

System slugs are reserved; user collections cannot reuse them.

## `CollectionConfig`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` | required | Matches `/^[a-z][a-z0-9_-]*$/` |
| `label` / `pluralLabel` | `string` | `slug` | Display names in Admin UI & OpenAPI |
| `description` | `string` | — | Subtitle shown in list view |
| `fields` | `FieldDefinition[]` | required | Declared fields using `field.*` builders |
| `drafts` | `boolean` | `true` | Adds `status` (`draft` \| `published`) and `scheduledPublishAt` |
| `timestamps` | `boolean` | `true` | Auto-manages `createdAt` and `updatedAt` |
| `softDelete` | `boolean` | `false` | Enables Trash (`deletedAt`), restore, and `?force=true` hard delete |
| `versions` | `boolean \| { maxPerDoc?: number }` | `false` | Records snapshots on create/update/publish/restore (`true` = max `25`) |
| `access` | `AccessControlConfig` | auth required | `read`, `create`, `update`, `delete` functions |
| `hooks` | `CollectionHooks` | — | `beforeValidate`, `beforeChange`, `afterChange`, `afterRead`, `beforeDelete`, `afterDelete` |
| `admin` | `CollectionAdminConfig` | — | `listColumns`, `defaultSort`, `useAsTitle`, `previewPath`, `hidden`, `group`, `icon` |

### Preview Path Template

Set `admin.previewPath` (e.g., `'/posts/:slug'` or `'/items/:id'`) to enable the **View** / **Preview Draft** button in the document editor.

- Published documents link directly to the resolved path.
- Draft documents route through `/api/cms/draft/enable?redirect=<path>`.

## All 13 Field Types (`field.*`)

Common options on every `BaseField`: `label`, `description`, `required`, `unique`, `indexed`, `defaultValue`, `hidden`, `readOnly`, `localized`, `admin` (`{ position: 'main' | 'sidebar', width, placeholder, component }`).

| Builder | Type | Notable Options | DB Storage |
| --- | --- | --- | --- |
| `field.text(name, opts)` | `'text'` | `minLength`, `maxLength`, `pattern` | `TEXT` (or JSON/JSONB if localized) |
| `field.textarea(name, opts)` | `'textarea'` | `minLength`, `maxLength`, `rows` | `TEXT` (or JSON/JSONB) |
| `field.richtext(name, opts)` | `'richtext'` | `format: 'tiptap-json' \| 'html' \| 'markdown'` | JSON/JSONB (`tiptap-json`) or `TEXT` |
| `field.number(name, opts)` | `'number'` | `integer`, `min`, `max`, `step` | `INTEGER` / `REAL` / `DOUBLE PRECISION` |
| `field.boolean(name, opts)` | `'boolean'` | — | `INTEGER (0/1)` (SQLite) / `BOOLEAN` (PG) |
| `field.date(name, opts)` | `'date'` | `includeTime` | `TEXT` ISO (SQLite) / `TIMESTAMPTZ` (PG) |
| `field.select(name, opts)` | `'select'` | `options: [{ label, value }]`, `multiple` | `TEXT` or JSON/JSONB |
| `field.slug(name, opts)` | `'slug'` | `from` (auto-slugifies from sibling field) | `TEXT` |
| `field.media(name, opts)` | `'media'` | `multiple`, `mimeTypes`, `maxFileSize` | `TEXT` ID or JSON/JSONB ID[] |
| `field.relation(name, opts)` | `'relation'` | `relationTo`, `multiple` | `TEXT` ID or JSON/JSONB ID[] |
| `field.json(name, opts)` | `'json'` | — | JSON / `JSONB` |
| `field.array(name, opts)` | `'array'` | `fields`, `minItems`, `maxItems` | JSON / `JSONB` |
| `field.blocks(name, opts)` | `'blocks'` | `blocks: [{ type, label, fields }]`, `minBlocks`, `maxBlocks` | JSON / `JSONB` |

### `blocks` Example

```ts
field.blocks('layout', {
  blocks: [
    {
      type: 'hero',
      label: 'Hero Section',
      fields: [
        field.text('heading', { required: true }),
        field.media('background'),
      ],
    },
    {
      type: 'cta',
      label: 'Call to Action',
      fields: [
        field.text('label', { required: true }),
        field.text('href', { required: true }),
      ],
    },
  ],
});
```

## Globals (`GlobalConfig`)

Globals store singleton documents such as site settings, navigation, or footer links:

```ts
{
  slug: 'site_settings',
  label: 'Site Settings',
  access: {
    read: () => true,
    update: ({ req }) => req.user?.role === 'admin',
  },
  fields: [
    field.text('siteName', { required: true }),
    field.textarea('tagline', { localized: true }),
  ],
}
```

## Multi-Language Localization (`i18n`)

Enable localization at the root config level, then mark individual fields `localized: true`:

```ts
localization: {
  locales: [
    { code: 'en', label: 'English' },
    { code: 'id', label: 'Bahasa Indonesia' },
  ],
  defaultLocale: 'en',
  fallback: true, // Falls back to defaultLocale when a translation is missing
}
```

- Storage uses a locale map object `{ "en": "Hello", "id": "Halo" }` in JSON (SQLite) / JSONB (PostgreSQL).
- Legacy plain scalar values remain readable and are treated as `defaultLocale`.
- Updating a single locale (`PATCH ?locale=id` with `{ title: 'Halo' }`) merges cleanly without overwriting other locales.
- Passing `locale: 'all'` returns and accepts full locale maps (used by the Admin UI editor).
- Auto-slug fields extract the `defaultLocale` string when `from` points to a localized field.

## Scheduled Publishing

Collections with `drafts: true` (the default) automatically gain a `scheduledPublishAt` timestamp column.

- Set `status: 'draft'` and `scheduledPublishAt` to an ISO timestamp in the Admin UI **Publishing** card or via API.
- Trigger `cms.publishDueScheduled()` or `POST /api/cms/publish-scheduled` from a cron job to publish all due drafts (clearing `scheduledPublishAt` and firing audit logs + webhooks).

## Lifecycle Hooks & Next.js Revalidation

Hook execution order:

- **Create / Update**: `beforeValidate` → Zod v4 validation → `beforeChange` → DB write → `afterChange` → `afterRead` → revision snapshot → audit log → dynamic webhooks.
- **Delete**: `beforeDelete` → DB soft/hard delete → `afterDelete` → audit log → dynamic webhooks.

Built-in Next.js cache revalidation helpers from `@rvcms/next`:

```ts
import { createGlobalRevalidateHooks, createRevalidateHooks } from '@rvcms/next';

// On a collection:
hooks: createRevalidateHooks({
  paths: (doc) => ['/', `/posts/${doc.slug}`],
  tags: ['posts'],
  onlyPublished: true,
});

// On a global:
hooks: createGlobalRevalidateHooks({
  paths: ['/'],
  tags: ['site_settings'],
});
```

## CLI (`@rvcms/cli`)

```bash
rvcms init [--dir <path>] [--force]
rvcms schema:check --config src/cms/rvcms.config.ts
rvcms generate:types --config src/cms/rvcms.config.ts --out src/cms/rvcms-types.generated.ts
rvcms generate:types --config src/cms/rvcms.config.ts --include-system
rvcms db:sync --config src/cms/rvcms.config.ts
rvcms seed --config src/cms/rvcms.config.ts [--admin-email <email> --admin-password <pass>]
```

- `init` scaffolds starter Next.js App Router integration files (`.env.example`, config, API catch-all, and `/admin` routes).
- `schema:check` validates config, slugs, relation references, and localization codes.
- `generate:types` outputs TypeScript interfaces for collections and globals without needing a live database connection.
- `db:sync` connects to the configured database and creates/updates all tables, columns, and indexes additively.
- `seed` idempotently creates default roles (`admin`, `editor`, `viewer`), default dynamic menus (`admin-sidebar`, `main-navbar`), sample categories/posts (if empty), and an optional initial admin user when `--admin-email` and `--admin-password` are explicitly provided.
