# Admin UI & Theming

The Admin UI lives in `@rvcms/next/admin` as a clean React client bundle built on **Ant Design v6**, **Tailwind CSS v4**, and **TipTap v3**. It contains zero runtime imports from `@rvcms/core` or any `node:*` module.

## Multi-Theme System (Persisted in Database)

Unlike browser-cookie themes, the active theme is stored in your CMS database (global key `__rvcms_admin_settings`), so all users see a consistent brand appearance across devices.

- On SSR, `AdminPage` reads `await cms.getActiveTheme()` and passes `initialTheme` to `<RVCMSAdminApp />`.
- Admins can switch themes from the header dropdown or the Command Palette (`⌘K`), triggering `PATCH /api/cms/theme`.
- Ant Design v6 CSS variables (`cssVar: { key: 'rvcms' }`) are mapped into Tailwind v4 utility tokens via `@theme inline` in `globals.css`.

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

## Built-In Views & Features

- **Dashboard (`/admin`)** — Collection KPIs (with Published/Draft breakdown), media count & total stored bytes, **Privacy-First Site Analytics** widget (`7d / 14d / 30d` trend bars, conversion rate, Top Pages, Top Referrers, Locales & Devices), **Drafts & Scheduled Queue** with one-click **Publish Due**, **Recent Activity** panel (permission-gated), active adapters, and current theme preset.
- **Schema Studio (`/admin/content-types`)** — Visual dynamic collection builder with **6 Starter Blueprints** (`Products`, `Portfolio Projects`, `Modular Landing Pages`, `FAQs`, `Events`, `Team Directory`), 13 field types (including recursive `array` & `blocks`), and live database schema sync.
- **Collection List (`/admin/collections/:slug`)** — **Multi-Layout Views** (`Table | Grid | Kanban` drag-and-drop), **Column Picker & Saved Filter Views**, search, sorting, pagination, status filter (`All` / `Published` / `Draft`), **`Scheduled`** badge, **Homepage** badge & 1-click **Set as Homepage**, **Bulk Publish / Set Draft**, bulk delete/restore, **Active / Trash** switcher (when `softDelete: true`), **Duplicate**, **Export JSON/CSV**, and **Import JSON/CSV** modal (`create` / `upsert`).
- **Document Editor (`/admin/collections/:slug/:id`)** — 2-column layout with sticky toolbar, **Split-Screen Live Preview** (`Desktop | Tablet | Mobile`, synced with active locale), TipTap v3 rich text editor (links, headings, code blocks, lists, inline Media Picker images), **Visual Block Picker** (wireframe cards, collapse/expand all, duplicate block, inline `Pick Media` for image URL fields), **Quick-Create Relation** (`+` modal), **Drag-and-Drop Reorder** (`array` & `blocks`), **Locale Switcher** with 1-click **`Copy from EN`**, **Publishing** scheduler (`datetime-local`), **SERP & Social OG Preview Card**, **Auto-Redirect 301** prompt on published slug change, **Editorial Notes** (`document_comments`), **Version History** drawer with field diff preview & rollback, **Duplicate**, **View / Preview Draft**, `⌘S`/`Ctrl+S` save shortcut, and unsaved-changes navigation guard.
- **Globals (`/admin/globals/:slug`)** — Singleton settings editor with built-in AntD `ColorPicker` (`admin: { component: 'color' }`), localization switcher, and permission-aware read-only state.
- **Media Library (`/admin/media`)** — Collapsible upload panel with optional folder input, **Browser Image Crop/Rotate/WebP Optimizer**, page-level drag-and-drop, unified search/type/sort toolbar, dot-grid asset previews (`Grid` / `List`), bulk selection & delete, and **Inspector Drawer** (video/image preview, Copy URL, Copy Markdown, specs grid, **`Used In` Usage Check**, Alt/Caption editor).
- **Forms (`/admin/forms`)** — Drag-and-drop dynamic form builder, live preview, submissions drawer with status updates & CSV export, honeypot spam filter, and optional SMTP notifications.
- **Redirects (`/admin/redirects`)** — 301/302 URL redirect rules with hit counts, loop guard, and live redirect tester.
- **Users (`/admin/users`)** — RBAC user management with custom role assignment and optional email invite.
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
