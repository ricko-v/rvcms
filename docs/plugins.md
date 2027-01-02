# Plugin System

`rvcms` supports a first-class, TypeScript-safe **Plugin Architecture** registered via `plugins: [...]` inside `defineConfig()`. Plugins can:

- Extend collections, globals, fields, hooks, or admin theme presets before schema compilation (`extendConfig`).
- Run asynchronous startup and shutdown hooks (`onInit` / `onClose`).
- Mount custom REST API endpoints under `/api/cms/plugins/<pluginName>/*` with automatic CSRF protection, auth/admin guards, and OpenAPI 3.1 documentation.
- Surface live metadata and mounted routes inside `GET /api/cms/schema` and the **Installed Plugins** table in `/admin/system`.

---

## Built-in Official Plugins

`@rvcms/core` ships with two ready-to-use official plugins:

### `seoFieldsPlugin(options?)`

Automatically injects SEO metadata fields (`metaTitle`, `metaDescription`, `ogImage`, and `noIndex`) into the editor sidebar of targeted collections (and optional globals), skipping any field that already exists. It also attaches a `beforeChange` hook to auto-populate blank `metaTitle` / `metaDescription` values from `title` / `excerpt`.

```ts
import { defineConfig, seoFieldsPlugin } from '@rvcms/core';

export default defineConfig({
  db,
  collections: [...],
  plugins: [
    seoFieldsPlugin({
      collections: ['posts', 'pages'], // omit to apply to all user collections
      globals: ['site_settings'],      // optional
      autoPopulateMetaTitle: true,
      titleField: 'title',
      autoPopulateMetaDescription: true,
      excerptField: 'excerpt',
    }),
  ],
});
```

### `readingTimePlugin(options?)`

Adds a read-only `readingTimeMinutes` integer field to targeted collections and calculates estimated reading time automatically on `beforeChange` from TipTap/ProseMirror JSON or plain/HTML strings.

```ts
import { defineConfig, readingTimePlugin } from '@rvcms/core';

export default defineConfig({
  db,
  collections: [...],
  plugins: [
    readingTimePlugin({
      collections: ['posts'],          // omit to target any collection containing sourceField
      sourceField: 'content',          // default: 'content'
      targetField: 'readingTimeMinutes',
      wordsPerMinute: 200,
    }),
  ],
});
```

Helper functions `estimateReadingTimeMinutes(value, wordsPerMinute?)` and `extractPlainTextForReadingTime(value)` are also exported from `@rvcms/core`.

### `aiAssistantPlugin(options?)`

Zero-dependency AI content assistant built on pure Web `fetch`. Supports **Google Gemini**, **OpenAI-compatible APIs** (OpenAI, OpenRouter, Groq, Ollama, etc.), or a custom `complete()` handler.

```ts
import { aiAssistantPlugin, defineConfig } from '@rvcms/core';

export default defineConfig({
  db,
  collections: [...],
  plugins: [
    aiAssistantPlugin({
      // Optional overrides — defaults to reading env vars automatically
      // GEMINI_API_KEY, OPENAI_API_KEY, RVCMS_AI_MODEL, RVCMS_AI_BASE_URL
      provider: 'auto',          // 'auto' | 'gemini' | 'openai' | 'custom'
      maxRequestsPerMinute: 20,  // per-user sliding-window limit
      // Optional SaaS quota & usage metering hooks (v0.5.0):
      checkQuota: async ({ cms, req, action }) => ({ allowed: true }), // false -> 429 TOO_MANY_REQUESTS
      onUsage: async ({ cms, req, action, provider, model }) => {
        // Record usage per user/tenant for billing or dashboards
      },
    }),
  ],
});
```

Mounted authenticated routes (all require login and appear in OpenAPI 3.1):

- `GET /api/cms/plugins/ai-assistant/status` — Returns `{ configured, provider, model }`.
- `POST /api/cms/plugins/ai-assistant/generate-blocks` — Generates schema-validated Page Builder section blocks (`collection`, `field`, `prompt`, optional `selectedBlockTypes`, `tone`, `locale`, `maxBlocks`) and returns sanitized blocks ready for Split Preview & Visual Sync.
- `POST /api/cms/plugins/ai-assistant/generate-content` — Generates, outlines, expands, or polishes rich-text articles (`mode: 'draft' | 'outline' | 'expand' | 'polish'`, `tone`, `length`) and returns clean **TipTap JSON** + `markdown`.
- `POST /api/cms/plugins/ai-assistant/generate-schema` — **AI Schema Architect**: generates new dynamic collection schemas (`mode: 'create'`) or suggests additional fields for an existing collection (`mode: 'extend'`), sanitized via `sanitizeGeneratedSchema()` (blocks reserved/prototype field names, allowlists `relationTo`, validates relative `previewPath`, enforces RBAC `allowedRoles` & per-user rate limits).
- `POST /api/cms/plugins/ai-assistant/generate-theme` — **AI Theme Designer**: proposes a matching base theme, color palette, typography, and layout configuration for `/admin/themes`.
- `POST /api/cms/plugins/ai-assistant/generate-seo` — Generates `metaTitle` (≤ 160 chars) & `metaDescription` (≤ 320 chars) from document title, excerpt, TipTap content, or Page Builder blocks.
- `POST /api/cms/plugins/ai-assistant/summarize` — Summarizes content into a concise `excerpt`.
- `POST /api/cms/plugins/ai-assistant/translate` — Translates localized `text` / `textarea` fields **and** TipTap `richtext` fields between configured locales (e.g. `EN → ID`).

When enabled, AI tools integrate directly into Admin Studio for users with edit permissions:

- **Document Editor (`/admin/collections/*`)**: **AI Assist** dropdown with **AI Page Section Builder**, **AI Rich Text Writer** (*Draft / Outline / Expand / Polish*, tone, length, and *Replace / Append*), **Generate SEO Meta**, **Summarize Excerpt**, and **Translate EN → ID**. Results are written into the editor form (marked `Unsaved`) so editors can review before saving.
- **Content Types (`/admin/content-types`)**: **AI Schema Architect** (create a new collection from a prompt) and **AI Suggest Fields** inside the Builder Drawer (extend an existing collection), always requiring human-in-the-loop review before syncing to the database.
- **Themes (`/admin/themes`)**: **AI Theme Designer** proposes tokens, fonts, and layout settings directly inside the Live Split Customizer.

---

## Authoring a Custom Plugin

Use `definePlugin()` from `@rvcms/core`:

```ts
import { definePlugin, field } from '@rvcms/core';

export function announcementsPlugin() {
  return definePlugin({
    name: 'announcements', // must match /^[a-z][a-z0-9_-]*$/ and be unique
    version: '1.0.0',
    description: 'Adds announcements collection and custom health endpoint.',

    extendConfig(config) {
      return {
        ...config,
        collections: [
          ...(config.collections ?? []),
          {
            slug: 'announcements',
            label: 'Announcement',
            fields: [field.text('title', { required: true })],
          },
        ],
      };
    },

    routes: [
      {
        method: 'GET',
        path: '/latest',
        summary: 'Fetch the latest published announcement',
        handler: async ({ cms, req }) => {
          const res = await cms.find(
            'announcements',
            { limit: 1, sort: '-createdAt' },
            { req },
          );
          return Response.json(res.docs[0] ?? null);
        },
      },
      {
        method: 'POST',
        path: '/items/:id/ack',
        summary: 'Admin-only acknowledgement action',
        requireAdmin: true,
        handler: async ({ params, req }) => {
          return Response.json({
            acknowledged: true,
            id: params.id,
            by: req.user?.email,
          });
        },
      },
    ],

    async onInit(cms) {
      console.log(`[announcements] initialized on ${cms.db.dialect}`);
    },

    async onClose() {
      console.log('[announcements] shutting down');
    },
  });
}
```

### Route Mounting & Security

All plugin routes defined on plugin `<name>` are mounted at:

```text
/api/cms/plugins/<name><route.path>
```

- **Auth guards**: Set `requireAuth: true` (`401` if unauthenticated) or `requireAdmin: true` (`401` if unauthenticated, `403` if role !== `'admin'`).
- **CSRF protection**: Mutating cookie-authenticated requests automatically go through the `@rvcms/next` origin check pipeline.
- **Path safety**: `normalizePluginRoutePath()` rejects empty paths, backslashes, and `.` / `..` traversal segments at config resolution time and request match time.
- **OpenAPI 3.1**: Registered plugin routes appear automatically under the `Plugins` tag in `/api/cms/openapi.json` (with `:param` converted to `{param}`).

### Lifecycle Order

1. `resolveConfig()` validates plugin names and route definitions, then executes `extendConfig()` sequentially in registration order before compiling schemas.
2. When dynamic content types (created in Schema Studio, e.g. `pages`) are loaded or saved, `extendCollection(collection, resolvedConfig)` runs for each registered plugin before `db.syncSchema()` — allowing plugins like `seoFieldsPlugin()` and `readingTimePlugin()` to augment both code-defined and dynamic collections.
3. `cms.init()` executes `onInit(cms)` sequentially **after** database connection, schema sync, and dynamic content-type loading.
4. `cms.close()` executes `onClose(cms)` in **reverse (LIFO)** order before closing email and database adapters.

> **Localization support**: Built-in `seoFieldsPlugin()` and `readingTimePlugin()` automatically unwrap localized field maps (`{ en: ..., id: ... }`) using `localization.defaultLocale` (falling back to the first non-empty locale) so auto-populated meta fields and reading-time calculations work accurately without double-counting translations.

### Diagnostics

Open **Admin → System & Backup (`/admin/system`)** to inspect all registered plugins, their versions, descriptions, and color-coded mounted API routes (green = public, gold = authenticated, red = admin-only).
