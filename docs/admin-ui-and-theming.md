# Admin UI & Theming

The Admin UI lives in `@rvcms/next/admin` as a clean React client bundle built on **Ant Design v6**, **Tailwind CSS v4**, and **TipTap v3**. It contains zero runtime imports from `@rvcms/core` or any `node:*` module.

## Zero-Config Styling (`@rvcms/next/admin.css`)

Import the pre-compiled Admin stylesheet in `src/app/(rvcms)/admin/layout.tsx`:

```tsx
import '@rvcms/next/admin.css';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AntdRegistry>{children}</AntdRegistry>;
}
```

`@rvcms/next/admin.css` ships pre-compiled Tailwind v4 layout utilities, Ant Design v6 CSS layer ordering, semantic theme token mappings (`--color-canvas`, `--color-surface`, `--color-border`, etc.), and TipTap prose rules — so host apps do **not** need Tailwind CSS configured just to run `/admin`.

## Fixed Scrollable Sidebar & Sticky Top Bar

The Admin shell pins the desktop sidebar to the viewport (`100dvh`, `position: sticky`) with:
- A pinned brand logo header (`shrink-0`).
- An independently scrollable menu area (`overscroll-behavior: contain`) with a thin theme-matched scrollbar.
- A sticky top header bar (`z-20`) keeping Command Palette (`⌘K`), **Appearance**, theme selector, and account controls always reachable on long editor pages.

## Multi-Theme System & Admin Appearance Studio (Persisted in Database)

Unlike browser-cookie themes, Admin UI theme settings are stored in your CMS database (global key `__rvcms_admin_settings`), completely independent from your public storefront `site_settings`, so all editors see a consistent workspace appearance across devices.

### 4 Built-In Studio Presets

Starting in `@rvcms/core@0.1.2`, `DEFAULT_THEME_PRESETS` includes four curated presets out of the box (no manual config required):

| Key | Label | Accent | Notes |
| --- | --- | --- | --- |
| `light` | **Studio Light** | `#0f766e` | Crisp neutral canvas (`#f4f6f5`) + white surfaces |
| `dark` | **Obsidian Dark** | `#2dd4bf` | Deep slate dark mode (`#0b0e11` / `#12161c`) |
| `compact` | **Studio Compact** | `#0f766e` | Higher-density Ant Design `compact` algorithm |
| `editorial` | **Warm Paper** | `#c2410c` | Editorial parchment surfaces (`#f6f1e9` / `#fdfaf5`) |

Sidebar and header backgrounds automatically inherit each preset's `colorBgContainer` (for example, `#fdfaf5` in **Warm Paper**).

### Admin UI Appearance Modal

Click **Appearance** (palette icon) in the Admin top bar (gated by the `theme` system permission and `allowUserSwitch`) to live-preview and persist custom overrides independently from public `site_settings`:

- **Base Theme Preset** — Switch between built-in or custom presets.
- **Primary Accent Color** — AntD `ColorPicker` + curated quick swatches.
- **Corner Radius** — `Sharp (4px)`, `Default (8px)`, `Soft (12px)`, or `Rounded (16px)`.
- **Sidebar & Header Background** — Optional hex color overrides (clear anytime to follow the active preset).
- **Admin Brand Title & Logo URL** — Optional Admin-only branding overrides (validated safe relative path or `http(s)` URL).
- **Reset Defaults** — Clears all custom overrides while keeping the selected base preset.

- On SSR, `AdminPage` reads `await cms.getActiveTheme()` and passes `initialTheme` to `<RVCMSAdminApp />`.
- Switching presets or saving overrides persists via `PATCH /api/cms/theme` and updates live across all sessions.
- Ant Design v6 CSS variables (`cssVar: { key: 'rvcms' }`) are mapped into Tailwind v4 utility tokens via `@theme inline` inside `@rvcms/next/admin.css`.

### Custom Theme Presets

```ts
admin: {
  basePath: '/admin',
  branding: { title: 'Acme CMS' },
  theme: {
    defaultTheme: 'brand',
    allowUserSwitch: true,
    presets: {
      brand: {
        label: 'Acme Light',
        algorithms: ['light'],
        token: {
          colorPrimary: '#0f766e',
          colorBgLayout: '#f4f6f5',
          colorBgContainer: '#ffffff',
          borderRadius: 8,
        },
      },
      dark: {
        label: 'Obsidian Dark',
        algorithms: ['dark'],
        token: {
          colorPrimary: '#2dd4bf',
          colorBgLayout: '#0b0e11',
          colorBgContainer: '#12161c',
          colorBgElevated: '#181d25',
          borderRadius: 8,
        },
      },
      compact: {
        label: 'Studio Compact',
        algorithms: ['light', 'compact'],
        token: {
          colorPrimary: '#0f766e',
          borderRadius: 6,
        },
      },
    },
  },
}
```

## Simple Mode vs Developer Mode, `ID / EN` & Quick Start

Starting in **`v0.5.0`**, Admin Studio ships a non-technical onboarding experience out of the box (persisted safely in `localStorage` without hydration mismatch):

- **Simple Mode (default) vs Developer Mode** — Hides 9 technical routes (`/content-types`, `/api-keys`, `/api-docs`, `/webhooks`, `/redirects`, `/roles`, `/system`, `/activity`, `/email`) and dialect badges until you toggle **Developer Mode** at the bottom of the sidebar.
- **`ID / EN` Admin UI Switcher** — Switch between English and Bahasa Indonesia across the Admin Shell, Dashboard, **Media Library**, **Site Themes**, and **Document Editor**.
- **Quick Start Checklist** — A dismissible 4-step live-progress checklist on `/admin` guiding new users through Site Identity, Themes, Homepage creation, and Media upload.
- **1-Click Business Starters** — Create a ready-made homepage, theme, and sample post in one click from 4 bilingual presets (**Company Profile**, **SaaS / POS**, **Cafe / F&B**, **Portfolio / Agency**). If a `home` page already exists, a separate **Draft** is created by default unless overwrite is explicitly checked.

## Built-In Views & Features

- **Dashboard (`/admin`)** — Collection KPIs (with Published/Draft breakdown), media count & total stored bytes, **Privacy-First Site Analytics** widget (`7d / 14d / 30d` trend bars, conversion rate, Top Pages, Top Referrers, Locales & Devices), **Drafts & Scheduled Queue** with one-click **Publish Due**, **Recent Activity** panel (permission-gated), active adapters, and current theme preset.
- **Schema Studio (`/admin/content-types`)** — Visual dynamic collection builder with **6 Starter Blueprints** (`Products`, `Portfolio Projects`, `Modular Landing Pages`, `FAQs`, `Events`, `Team Directory`), 13 field types (including recursive `array` & `blocks`), and live database schema sync.
- **Collection List (`/admin/collections/:slug`)** — **Multi-Layout Views** (`Table | Grid | Kanban` drag-and-drop), **Column Picker & Saved Filter Views**, search, sorting, pagination, status filter (`All` / `Published` / `Draft`), **`Scheduled`** badge, **Homepage** badge & 1-click **Set as Homepage**, **Bulk Publish / Set Draft**, bulk delete/restore, **Active / Trash** switcher (when `softDelete: true`), **Duplicate**, **Export JSON/CSV**, and **Import JSON/CSV** modal (`create` / `upsert`).
- **Document Editor (`/admin/collections/:slug/:id`)** — 2-column layout with sticky toolbar, **Split-Screen Live Preview** (`Desktop | Tablet | Mobile`, synced with active locale) with **Interactive Visual Editing (2-Way Block Sync)**, TipTap v3 rich text editor (links, headings, code blocks, lists, inline Media Picker images), **Visual Block Picker** (wireframe cards, collapse/expand all, duplicate block, **Locate in Preview**, inline `Pick Media` for image URL fields), **Quick-Create Relation** (`+` modal), **Drag-and-Drop Reorder** (`array` & `blocks`), **Locale Switcher** with 1-click **`Copy from EN`**, **Publishing** scheduler (`datetime-local`), **SERP & Social OG Preview Card**, **Auto-Redirect 301** prompt on published slug change, **Editorial Notes** (`document_comments`), **Version History** drawer with field diff preview & rollback, **Duplicate**, **View / Preview Draft**, `⌘S`/`Ctrl+S` save shortcut, and unsaved-changes navigation guard.
- **Globals (`/admin/globals/:slug`)** — Singleton settings editor with built-in AntD `ColorPicker` (`admin: { component: 'color' }`), localization switcher, and permission-aware read-only state.
- **Media Library (`/admin/media`)** — Collapsible upload panel with optional folder input, **`Auto-optimize > 1.5 MB`** WebP auto-compression (enabled by default, max `1600px`), **Browser Image Crop/Rotate/WebP Optimizer**, page-level drag-and-drop, unified search/type/sort toolbar, dot-grid asset previews (`Grid` / `List`), bulk selection & delete, and **Inspector Drawer** (video/image preview, Copy URL, Copy Markdown, specs grid, **`Used In` Usage Check**, Alt/Caption editor).
- **Forms (`/admin/forms`)** — Drag-and-drop dynamic form builder, live preview, submissions drawer with status updates & CSV export, honeypot spam filter, and optional SMTP notifications.
- **Redirects (`/admin/redirects`)** — 301/302 URL redirect rules with hit counts, loop guard, and live redirect tester.
- **Users (`/admin/users`)** — RBAC user management with custom role assignment and optional email invite.

### Interactive Visual Editing (2-Way Block Sync)

`@rvcms/next/visual-editing` provides a lightweight, zero-dependency, same-origin bridge between the Document Editor and your public preview iframe:

```tsx
// In your public site shell (activates only inside the Admin Live Preview iframe with ?rvcms_visual=1)
import { VisualEditingBridge } from '@rvcms/next/visual-editing';

<VisualEditingBridge accentColor="#0f766e" />
```

```tsx
// In your block renderer (works in both Server and Client Components)
import { rvcmsBlockProps } from '@rvcms/next';

{blocks.map((block, index) => (
  <div key={index} {...rvcmsBlockProps('sections', index, block.blockType)}>
    {/* render section */}
  </div>
))}
```

When opened via **Split-Screen Live Preview**, clicking a block in the editor scrolls & highlights that section in the preview (and opens Split Preview if closed), while clicking a section in **Click to Edit** mode expands, scrolls to, and focuses the matching block in the editor. Switch to **Browse** mode to click links and interactive controls normally inside the preview iframe.
- **Roles & Permissions (`/admin/roles`)** — Dynamic role builder with checkbox permission matrices for Collections (`read/create/update/delete`), Globals (`read/update`), and System Features.
- **Menus (`/admin/menus`)** — Visual dynamic menu builder with drag-and-drop reordering, nested dropdown submenus, **Sync with Schema**, Export/Import JSON, `Editor | Preview by Role`, and **Seed Default Menus**.
- **Activity Log (`/admin/activity`)** — Audit trail with action filter, search, details JSON, and clickable document links.
- **API Keys (`/admin/api-keys`)** — Token issuance (one-time secret display), custom role scoping, revocation, and direct **OpenAPI 3.1 Spec** link.
- **API Docs (`/admin/api-docs`)** — Interactive OpenAPI 3.1 Explorer with Bearer key testing, live *Try it out*, and Copy `curl`.
- **Webhooks (`/admin/webhooks`)** — Dynamic webhook CRUD, HMAC secret generator, event & collection scoping, active toggle, last delivery status, and **Test** ping button.
- **Email / SMTP (`/admin/email`)** — Adapter connectivity check and test email sender.
- **System & Backup (`/admin/system`)** — System diagnostics, full content JSON export (excludes `users`, `sessions`, `api_keys`, `password_resets`), and restore with dry-run preview.
- **Security & Sessions (User Menu)** — Modal with **Active Sessions** manager (list devices, revoke session, sign out other devices) and optional **Two-Factor Auth (2FA · TOTP RFC 6238)** setup/disable flow.
- **Command Palette (`⌘K` / `Ctrl+K`)** — Keyboard-driven global search across documents, media, collections, globals, permitted system views, quick-create actions, DB theme presets, and OpenAPI spec.

## Public Brand Identity Studio & Dark Mode

In `apps/web`, the `site_settings` global controls public storefront branding directly from `/admin/globals/site_settings`:

- **`siteLogo` & `favicon`** — Media picker fields rendered in `<SiteShell>` header/footer and page `<head>` metadata.
- **`fontPairing`** — Switch display typography between `editorial` (*Instrument Serif + Plus Jakarta Sans*), `modern` (*Plus Jakarta Sans*), and `technical` (*JetBrains Mono*).
- **`primaryColor` & `backgroundColor`** — Built-in Color Picker tokens mapped to `--site-accent` and `--site-bg`.
- **`allowDarkMode`** — Enables a FOUC-free Light / Dark Mode toggle in the public header backed by `<meta name="color-scheme">` and CSS `light-dark()`.

## Custom Field Registry

Override any field's editor UI by setting `admin: { component: 'yourKey' }` in the schema and passing `customFields` to `<RVCMSAdminApp />`.

### 1. Reference the Component Name in `rvcms.config.ts`

```ts
field.text('accentColor', {
  label: 'Accent Color',
  defaultValue: '#0f766e',
  admin: {
    position: 'sidebar',
    component: 'colorPicker',
  },
});
```

### 2. Create a Client Component (`src/components/cms-fields.tsx`)

```tsx
'use client';

import type { CustomFieldProps, CustomFieldRegistry } from '@rvcms/next/admin';
import { Input } from 'antd';

function ColorPickerField({ value, readOnly, onChange }: CustomFieldProps) {
  const color = typeof value === 'string' ? value : '#0f766e';
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        disabled={readOnly}
        value={color}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent p-0.5"
      />
      <Input
        disabled={readOnly}
        value={color}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono text-xs"
      />
    </div>
  );
}

export const customFields: CustomFieldRegistry = {
  colorPicker: ColorPickerField,
};
```

### 3. Pass `customFields` to `<RVCMSAdminApp />`

```tsx
<RVCMSAdminApp
  apiBasePath="/api/cms"
  basePath="/admin"
  initialTheme={initialTheme}
  customFields={customFields}
/>
```

`customFields` is also forwarded automatically into nested `array` and `blocks` fields.
