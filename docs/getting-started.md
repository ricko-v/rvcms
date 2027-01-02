# Getting Started

This guide walks through running the `rvcms` demo monorepo and embedding `rvcms` into your own Next.js App Router project.

## Prerequisites

- **Node.js** `20+` (developed on Node `26`)
- **pnpm** `10+` (`packageManager: "pnpm@12.15.0"` in root `package.json`)

## 1. Run the Demo App (`apps/web`)

```bash
pnpm install
pnpm build
pnpm generate:types
pnpm --filter @rvcms/web dev
```

Visit:

- **`http://localhost:3000`** — Storefront reading published posts via the Local API (`getCMS()`), with automatic relation/media population and `?lang=en|id` switching.
- **`http://localhost:3000/posts/<slug>`** — Article detail page rendering TipTap JSON content with Draft Preview banner support.
- **`http://localhost:3000/admin`** — Full Admin UI. On an empty database, the first-run wizard prompts you to create the initial `admin` user.
- **`http://localhost:3000/api/cms/health`** — Adapter health check JSON.
- **`http://localhost:3000/api/cms/openapi.json`** — Auto-generated OpenAPI 3.1.0 specification.

> **Important:** After editing `rvcms.config.ts` (adding collections, fields, `softDelete`, `versions`, or `localization`), restart the Next.js dev server or run `rvcms db:sync` so `syncSchema()` applies additive tables and columns.

## 2. Create a New App with `create-rvcms` (Recommended)

Scaffold a complete, ready-to-run Next.js App Router + `rvcms` project in one command (zero runtime dependencies):

```bash
pnpm create rvcms my-app
# or
npx create-rvcms my-app
```

Or run non-interactively with flags:

```bash
pnpm create rvcms my-app \
  --template landing \
  --db sqlite \
  --storage local \
  --email console \
  --yes
```

| Flag | Values | Default |
| --- | --- | --- |
| `--template <name>` | `landing` | `landing` |
| `--db <adapter>` | `sqlite`, `postgres`, `mysql` | `sqlite` |
| `--storage <adapter>` | `local`, `s3` | `local` |
| `--email <adapter>` | `console`, `smtp` | `console` |
| `--pm <manager>` | `pnpm`, `npm`, `yarn`, `bun` | auto-detected |
| `--install` / `--no-install` | boolean | prompt (`false` with `-y`) |
| `-y, --yes` | skip interactive prompts | `false` |
| `--force` | allow scaffolding into a non-empty folder | `false` |

The interactive wizard lets you pick each option with arrow keys (no manual typing required). The `landing` starter comes pre-configured with 5 built-in themes, 12 page blocks, a themed **`/posts`** blog archive, **`sitemap.ts`** & **`robots.ts`** (`NEXT_PUBLIC_SITE_URL`), Business Essentials in `site_settings` (logo, favicon, floating WhatsApp CTA, social links, optional GA4 / Meta Pixel), `@rvcms/next/admin.css`, `@rvcms/next/themes.css`, the Visual Editing Bridge, and hardened Draft Preview routes (`sanitizeRelativeRedirect`).

> **Note:** Starting in `@rvcms/cli@0.2.0`, CLI commands (`db:sync`, `schema:check`, `generate:types`, `seed`) automatically load `.env.local` and `.env` (`shell env > .env.local > .env`) with zero extra dependencies.

## 3. Integrate into an Existing Next.js App Router Project

### Install Packages

```bash
pnpm add @rvcms/core @rvcms/next @rvcms/db-sqlite @rvcms/storage-local
# Optional adapters:
pnpm add @rvcms/db-postgres @rvcms/db-mysql @rvcms/storage-s3 @rvcms/email-smtp
# Admin UI peer dependencies:
pnpm add antd @ant-design/cssinjs @ant-design/icons @ant-design/nextjs-registry \
  @tiptap/react @tiptap/starter-kit @tiptap/extension-image @tiptap/pm
# CLI (optional dev dependency):
pnpm add -D @rvcms/cli
```

### Scaffold Files Automatically with `rvcms init` (Optional)

```bash
npx rvcms init
```

This creates `src/cms/rvcms.config.ts`, `src/app/api/cms/[...slug]/route.ts`, `src/app/(rvcms)/admin/layout.tsx`, `src/app/(rvcms)/admin/[[...segments]]/page.tsx`, and `.env.example` (skipping existing files unless `--force` is passed).

### Create `src/cms/rvcms.config.ts`

```ts
import {
  consoleEmailAdapter,
  field,
  type RVCMSConfig,
} from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';
import { createLocalCMS, createRevalidateHooks } from '@rvcms/next';
import { localStorageAdapter } from '@rvcms/storage-local';

export function buildConfig(): RVCMSConfig {
  return {
    db: sqliteAdapter({ url: process.env.SQLITE_URL ?? 'file:./rvcms.db' }),
    storage: localStorageAdapter({
      directory: './uploads',
      publicUrlBase: '/api/cms/media/file',
    }),
    email: consoleEmailAdapter({ defaultFrom: 'rvcms <noreply@rvcms.local>' }),
    collections: [
      {
        slug: 'posts',
        label: 'Post',
        pluralLabel: 'Posts',
        drafts: true,
        softDelete: true,
        versions: { maxPerDoc: 25 },
        admin: {
          listColumns: ['title', 'slug', 'updatedAt'],
          useAsTitle: 'title',
          previewPath: '/posts/:slug',
          defaultSort: '-createdAt',
        },
        access: {
          read: ({ req }) =>
            req.user ? true : { status: { equals: 'published' } },
          create: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          update: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          delete: ({ req }) => req.user?.role === 'admin',
        },
        hooks: createRevalidateHooks({
          paths: ['/'],
          tags: ['posts'],
          onlyPublished: true,
        }),
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.richtext('content', { format: 'tiptap-json' }),
          field.media('coverImage', { admin: { position: 'sidebar' } }),
        ],
      },
    ],
  };
}

export const getCMS = createLocalCMS(buildConfig);
```

### Mount the Catch-All REST API Route

Create `src/app/api/cms/[...slug]/route.ts`:

```ts
import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS);
```

### Mount Draft Preview Endpoints (Optional)

Create `src/app/api/cms/draft/enable/route.ts`:

```ts
import { extractCredentials } from '@rvcms/next/api';
import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRedirect(url.searchParams.get('redirect'));

  const cms = await getCMS();
  const credentials = extractCredentials(request, cms.config.auth.cookieName);
  const reqCtx = await cms.auth.resolveRequestContext(credentials);

  if (!reqCtx.user) {
    return NextResponse.redirect(new URL('/admin', url.origin));
  }

  const dm = await draftMode();
  dm.enable();
  return NextResponse.redirect(new URL(redirectPath, url.origin));
}
```

And `src/app/api/cms/draft/disable/route.ts` calls `(await draftMode()).disable()` and redirects back to the sanitized path.

### Mount the Admin UI

Create `src/app/(rvcms)/admin/layout.tsx`:

```tsx
import '@rvcms/next/admin.css';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AntdRegistry>{children}</AntdRegistry>;
}
```

Create `src/app/(rvcms)/admin/[[...segments]]/page.tsx`:

```tsx
import { RVCMSAdminApp } from '@rvcms/next/admin';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cms = await getCMS();
  const initialTheme = await cms.getActiveTheme();

  return (
    <RVCMSAdminApp
      apiBasePath="/api/cms"
      basePath="/admin"
      initialTheme={initialTheme}
    />
  );
}
```

### Optional: Tailwind CSS v4 + Ant Design v6 Layering in Host App

Importing `@rvcms/next/admin.css` in `src/app/(rvcms)/admin/layout.tsx` already ships pre-compiled Admin UI layout utilities and Ant Design v6 theme token mappings (`--color-canvas`, `--color-surface`, `--color-border`, etc.), so Tailwind CSS v4 is **not required** in your host app just to run `/admin`.

If your host app uses Tailwind CSS v4 and you want to customize Admin styles directly in `src/app/globals.css`:

```css
@layer theme, base, antd, components, utilities;
@import "tailwindcss";
/* Only needed when consuming @rvcms/next from a monorepo workspace: */
@source "../../../../packages/next/src/admin";

@theme inline {
  --color-primary: var(--ant-color-primary);
  --color-surface: var(--ant-color-bg-container);
  --color-canvas: var(--ant-color-bg-layout);
  --color-elevated: var(--ant-color-bg-elevated);
  --color-border: var(--ant-color-border);
  --color-foreground: var(--ant-color-text);
  --color-muted: var(--ant-color-text-secondary);
}
```

## 3. Generate Types & Check Schema

```bash
npx rvcms schema:check --config src/cms/rvcms.config.ts
npx rvcms generate:types --config src/cms/rvcms.config.ts --out src/cms/rvcms-types.generated.ts
npx rvcms db:sync --config src/cms/rvcms.config.ts
```

## Next Steps

- Define rich schemas in [Schema & Fields](schema-and-fields.md)
- Switch to PostgreSQL, S3/R2, or SMTP in [Adapters](adapters.md)
- Customize themes or add custom fields in [Admin UI & Theming](admin-ui-and-theming.md)
