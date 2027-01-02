# rvcms

[![npm version](https://img.shields.io/npm/v/%40rvcms%2Fcore?label=%40rvcms%2Fcore&color=0f766e)](https://www.npmjs.com/package/@rvcms/core)
[![npm packages](https://img.shields.io/badge/npm-%40rvcms%2F*-cb3837?logo=npm)](https://www.npmjs.com/org/rvcms)
[![CI](https://github.com/ricko-v/rvcms/actions/workflows/ci.yml/badge.svg)](https://github.com/ricko-v/rvcms/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-GitHub%20Pages-1f6feb?logo=astro)](https://ricko-v.github.io/rvcms/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Code-first + Schema Studio, database-agnostic, S3-ready universal headless CMS for Next.js with an **Ant Design v6 + Tailwind CSS v4** multi-theme Admin UI (persisted in the database), **Modular Page Builder**, **Built-in Site Chrome & Dark Mode**, **Privacy-First Analytics**, and a zero-dependency **`@rvcms/client` Headless SDK**.

## Highlights

- **Database-agnostic (`DatabaseAdapter`)** — SQLite / LibSQL (`@rvcms/db-sqlite`), PostgreSQL (`@rvcms/db-postgres`, including Neon, Supabase, and PGlite), and MySQL / MariaDB (`@rvcms/db-mysql`, including PlanetScale & TiDB) via Drizzle ORM, plus `MemoryDatabaseAdapter` for tests and a runner-agnostic contract test suite.
- **Storage-agnostic (`StorageAdapter`)** — Local filesystem with path-traversal protection (`@rvcms/storage-local`) and S3-compatible object storage (`@rvcms/storage-s3`) for AWS S3, Cloudflare R2, and MinIO with SigV4 presigned browser uploads.
- **Email-agnostic (`EmailAdapter`)** — Console adapter for local dev and SMTP (`@rvcms/email-smtp` via Nodemailer) for invites, password resets, form notifications, and test delivery.
- **Public Site Theme System (`@rvcms/next/themes`, `/admin/themes`)** — WordPress-style switchable public themes with **5 built-in themes** (`Editorial Paper`, `SaaS Obsidian`, `Boutique Commerce`, `Swiss Studio`, `Clean Corporate`), universal Light/Dark mode toggle, live split customizer, Business Essentials (logo/favicon, floating WhatsApp CTA, social links, GA4/Meta Pixel), JSON preset import/export, Level-2 React block overrides, and `defineTheme()` custom themes. See [docs/themes.md](docs/themes.md).
- **Visual Page Studio (`v0.6.0`)** — Framer/Shopify-style full-screen 3-panel visual page builder with **Integrated Theme Switcher** (`Entire Website` vs `This Page Only`), inline click-to-edit text & 1-click photo replacement, free per-section `_style` colors/alignment/spacing, authentic `Desktop | Tablet | Mobile` preview frames, `EN / ID` locale switching, collapsible responsive panels, and **Contextual AI Copilot** per section (`POST /edit-block` with 1-click Undo & Insert Below).
- **Non-Technical Studio (`v0.5.0`)** — **Simple Mode** (default, hiding 9 dev routes) vs **Developer Mode**, **`ID / EN` Admin UI localization**, dismissible 4-step live-progress **Quick Start Checklist**, **1-Click Business Starters** (*Zero Blank Screen*), and **Media Auto-Optimize > 1.5 MB** WebP compression.
- **SaaS Multi-Tenant & Quota Guardrails (`v0.5.0`)** — Request-aware `createRVCMSRouteHandlers((request) => ...)`, media storage quotas (`maxTotalBytes`, `maxFileSize`, `checkQuota`, `getStorageUsage()` → `413 STORAGE_QUOTA_EXCEEDED`), and `aiAssistantPlugin` `checkQuota` / `onUsage` metering hooks (`429 TOO_MANY_REQUESTS`).
- **Plugin Architecture (`plugins: [...]`)** — Author typed plugins with `definePlugin()`, extend config/schemas (`extendConfig`, `extendCollection`), register `onInit`/`onClose` lifecycle hooks, mount custom REST routes under `/api/cms/plugins/<name>/*` (with automatic CSRF, auth/admin guards, and OpenAPI 3.1 docs), inspect active plugins in `/admin/system`, or use built-in **`seoFieldsPlugin()`**, **`readingTimePlugin()`**, and **`aiAssistantPlugin()`** (Gemini / OpenAI-compatible AI Assist in the editor).
- **Visual Schema Studio (`/admin/content-types`)** — Create and edit collections visually with **6 Starter Blueprints** (`Products`, `Portfolio Projects`, `Modular Landing Pages`, `FAQs`, `Events`, `Team Directory`), 13 field types (including recursive `array` & `blocks`), and live `CREATE TABLE` / `ALTER TABLE` schema sync.
- **Modular Page Builder & Built-in Site Chrome** — 12 ready-to-use blocks (`hero`, `stats`, `features`, `split`, `testimonials`, `richtext`, `pricing`, `posts`, `gallery` with native `<dialog>` lightbox, `faq`, `form`, `cta`), **Visual Block Picker**, collapse/duplicate controls, inline **`Pick Media`**, drag-and-drop reorder, root-level `/:slug` pages, 1-click **Set as Homepage**, and shared sticky/minimal/hidden **Header & Footer** with smooth-scroll section anchors.
- **Brand Identity Studio & Public Dark Mode** — Manage **Site Logo**, **Favicon**, **Font Pairing** (`Editorial Serif`, `Modern Geometric`, `Clean Technical`), built-in **Color Picker** (`--site-accent`, `--site-bg`), and a FOUC-free Light / Dark Mode toggle (`<meta name="color-scheme">` + CSS `light-dark()`).
- **SEO Pro, Public Blog & Live Search** — Dynamic `generateMetadata()`, **`/api/og`** auto Open Graph card generator, **JSON-LD** (`WebSite`, `FAQPage`, `BlogPosting`), **`sitemap.xml`**, **`robots.txt`**, **`rss.xml`**, SERP & OG preview card in the editor, full **`/posts`** blog archive (search, category filter pills, spotlight card, pagination), and public **`⌘K` Live Search** modal (`/api/search`).
- **Built-in Privacy-First Analytics** — Cookieless beacon (`POST /api/cms/analytics/track`) tracking pageviews, referrers, locales, devices, and form conversions with `7d / 14d / 30d` trend charts directly in the Admin Dashboard.
- **Website & Growth Suite** — **Form Builder & Submissions** (`/admin/forms`, honeypot spam filter, CSV export, SMTP alerts), **URL Redirects** (`/admin/redirects`, 301/302 proxy with hit counts & auto-301 on published slug change), **Editorial Notes** per document, **System Diagnostics & Full JSON Backup/Restore** (`/admin/system`, with dry-run mode).
- **Media Library Pro** — Collapsible drag-and-drop upload panel, **Browser Image Crop/Rotate/WebP Optimizer**, and **Media Usage Check (`Used In`)** preventing broken images before deletion.
- **Multi-Theme Admin UI & Editorial Workflow** — Ant Design v6 CSS variables synced with Tailwind CSS v4 (persisted in DB), **Multi-Layout Collection Views** (`Table | Grid | Kanban`), **Saved Filter Views & Column Picker**, **Split-Screen Live Preview** (`Desktop | Tablet | Mobile`, locale-synced), **Draft/Published/Scheduled Publishing**, **Version History & Diff Rollback**, **Soft Delete (Trash)**, **Duplicate**, **Import/Export JSON & CSV**, and **Full `EN/ID` Localization** with 1-click **`Copy from EN`**.
- **Security & Admin Security Pro** — `scrypt` password hashing, HTTP-only session cookies, Bearer API keys, **Active Sessions Manager** (list, revoke, sign out other devices), optional **TOTP Two-Factor Authentication (RFC 6238)** using `node:crypto`, **Dynamic Roles & Permission Matrix** (`/admin/roles`) with row-level `WhereClause` access control, **Dynamic Menu Manager** (`/admin/menus` with nested submenus & role preview), rate limiting, CSRF protection, and immutable **Audit Log** (`/admin/activity`).
- **Developer & Headless DX** — **Interactive OpenAPI 3.1 Explorer** (`/admin/api-docs`), zero-dependency **`@rvcms/client`** TypeScript SDK, CLI (`rvcms init`, `schema:check`, `generate:types`, `db:sync`, `seed`), global live **`⌘K` Command Palette**, **Custom Field Registry**, **Dynamic Webhooks Manager** (HMAC-SHA256), standalone **Dockerfile + Docker Compose** (Postgres + MinIO + Mailpit), and **GitHub Actions CI**.

## Workspace Layout

```text
rvcms/
├── packages/
│   ├── core/            # @rvcms/core — config, schema, 13 fields, Zod v4, query AST, RBAC, Auth/TOTP/Media/Email, analytics, forms, redirects, backup, OpenAPI, webhooks
│   ├── db-sqlite/       # @rvcms/db-sqlite — SQLite / LibSQL adapter (Drizzle ORM)
│   ├── db-postgres/     # @rvcms/db-postgres — PostgreSQL adapter (Drizzle ORM, native JSONB & TIMESTAMPTZ)
│   ├── db-mysql/        # @rvcms/db-mysql — MySQL 8+ / MariaDB adapter (Drizzle ORM, mysql2)
│   ├── storage-local/   # @rvcms/storage-local — local filesystem storage with path containment
│   ├── storage-s3/      # @rvcms/storage-s3 — AWS S3, Cloudflare R2, MinIO adapter (SigV4 presigned URLs)
│   ├── email-smtp/      # @rvcms/email-smtp — SMTP email adapter (Nodemailer)
│   ├── next/            # @rvcms/next — Local API, /api/cms/[...slug] route handlers, redirect proxy, SEO feeds, @rvcms/next/admin UI
│   ├── client/          # @rvcms/client — zero-dependency isomorphic Headless SDK (pure Web fetch)
│   ├── cli/             # @rvcms/cli — rvcms init, schema:check, generate:types, db:sync, seed
│   └── create-rvcms/    # create-rvcms — zero-dependency project scaffolder (pnpm create rvcms)
├── apps/
│   ├── web/             # @rvcms/web — Next.js 16 demo app (Modular Landing Pages, /posts, /api/og, /api/search, EN/ID i18n, Dark Mode)
│   └── docs/            # @rvcms/docs — Static Astro documentation site sourced from docs/*.md and CHANGELOG.md
└── docs/                # Complete technical documentation (source of truth)
```

## Quick Start

### Create a New Next.js + rvcms App (`create-rvcms`)

```bash
pnpm create rvcms my-app
# or non-interactive:
pnpm create rvcms my-app --template landing --db sqlite --storage local --yes
```

### Install in an Existing Next.js App (npm)

```bash
pnpm add @rvcms/core @rvcms/next @rvcms/db-sqlite @rvcms/storage-local
pnpm dlx @rvcms/cli init
```

### Run from This Monorepo

```bash
pnpm install
pnpm build
pnpm generate:types
pnpm seed            # Optional: seed default roles, dynamic menus, and sample content
pnpm --filter @rvcms/web dev
pnpm --filter @rvcms/docs dev   # Static Astro docs site on http://localhost:4321
```

Or launch the full production-like stack (**PostgreSQL + MinIO + Mailpit + Web**) with Docker:

```bash
docker compose up --build
```

Open:
- `http://localhost:3000` — Bilingual Modular Landing Page (`?lang=en|id`, Light/Dark toggle, `⌘K` search)
- `http://localhost:3000/about` — Example company profile with `split`, `stats`, and `gallery` lightbox
- `http://localhost:3000/launch-offer` — Example campaign page using `minimal` header mode
- `http://localhost:3000/posts` — Public blog archive with category filter pills, search & pagination
- `http://localhost:3000/admin` — Admin UI (Dashboard Analytics, Schema Studio, Page Builder, Media, Roles, Menus, Forms, Redirects, API Docs, System & Backup)
- `http://localhost:3000/api/og?title=Hello+rvcms&badge=Live` — Dynamic Open Graph image generator
- `http://localhost:3000/sitemap.xml` · `http://localhost:3000/rss.xml` · `http://localhost:3000/api/cms/openapi.json`

Copy [apps/web/.env.example](apps/web/.env.example) to `apps/web/.env.local` to configure PostgreSQL, S3 / Cloudflare R2 / MinIO, or SMTP.

## Documentation

Browse the live documentation site at **https://ricko-v.github.io/rvcms/** or read the Markdown guides directly in this repository:

| Guide | Description |
| --- | --- |
| [Getting Started](docs/getting-started.md) | Run the monorepo demo and integrate `rvcms` into any Next.js App Router app |
| [Schema & Fields](docs/schema-and-fields.md) | Collections, globals, all 13 field types, i18n, scheduling, hooks, and CLI |
| [Adapters](docs/adapters.md) | SQLite, PostgreSQL, Local, S3/R2/MinIO, SMTP, and building custom adapters |
| [API & Security](docs/api-and-security.md) | Local API, `@rvcms/client`, REST reference, Sessions & 2FA TOTP, RBAC, rate limiting, CSRF, webhooks |
| [Admin UI & Theming](docs/admin-ui-and-theming.md) | Ant Design v6 + Tailwind v4 DB-persisted theming, all admin views, Brand Identity Studio, `⌘K`, custom fields |
| [Deployment](docs/deployment.md) | Environment variables, Vercel + Postgres + R2, Docker Compose, production checklist |

## Workspace Commands

```bash
pnpm build           # Build all packages and apps/web
pnpm dev             # Run dev watchers in parallel
pnpm generate:types  # Generate TypeScript interfaces from apps/web/src/cms/rvcms.config.ts
pnpm seed            # Seed default roles, dynamic menus, and sample content
pnpm typecheck       # Type-check all workspaces
pnpm test            # Run all Vitest unit, webhook, CLI, SDK, and adapter contract suites
pnpm clean           # Clean build artifacts
```

## Community & License

- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)
- [MIT License](LICENSE)
