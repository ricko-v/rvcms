# Site Themes (WordPress-Style Public Theme System)

Starting in **`v0.3.0`**, rvcms ships a built-in, type-safe **Public Site Theme System** that cleanly separates your **content** (`pages`, 12 modular blocks, `posts`, `menus`, `site_settings`) from your **visual presentation**.

Switch your entire public website between **5 built-in themes** in one click from **`/admin/themes`**, preview drafts live before activating, customize colors/typography/layout per theme, or register custom themes with `defineTheme()`.

---

## Built-in Themes

| Theme ID | Name | Category | Visual Style |
| --- | --- | --- | --- |
| `editorial-paper` | **Editorial Paper** *(default)* | `editorial` | Warm `#f6f1e9` canvas, Instrument Serif display font, subtle dot-matrix hero aura, elevated cards. |
| `saas-obsidian` | **SaaS Obsidian** | `saas` | Dark-first `#090b10` canvas, cyan/indigo ambient spotlight hero, translucent glass cards. |
| `boutique-commerce` | **Boutique Commerce** | `commerce` | Clean ivory storefront, centered brand header, warm terracotta accent, optional announcement bar. |
| `swiss-studio` | **Swiss Studio** | `creative` | Architectural `0px` sharp corners, bold `2px` borders, brutalist offset shadows, monospace display headings. |
| `clean-corporate` | **Clean Corporate** | `corporate` | Crisp slate/blue enterprise palette, clean bordered cards, balanced hero trust strip. |

All built-in themes are registered automatically when you call `defineConfig()` / `createRVCMS()`.

---

## Managing Themes in `/admin/themes`

Open **`/admin/themes`** inside Admin Studio to:

1. **Browse & Filter:** Search by name/ID/tags or filter by category (`Editorial`, `SaaS`, `Commerce`, `Creative`, `Corporate`, `Blog`, `Custom`). Each card renders a **live mini-mockup** of the theme's tokens and layout.
2. **Live Preview Before Activating:** Click **Preview** on any theme to inspect your real website inside a responsive modal (`Desktop` | `Tablet` | `Mobile`). Previews use `?rvcms_theme=<theme-id>` and are strictly restricted to authenticated `admin` / `editor` users.
3. **1-Click Activate:** Click **Activate** to persist the active theme in `__rvcms_site_theme` and automatically revalidate Next.js routes (`revalidatePath('/', 'layout')`).
4. **Customize Per Theme (WordPress-Style Live Split Customizer):** Open the full split-screen Customizer workspace with controls on the left and a live responsive iframe preview on the right (`Home /` | `Blog /posts`, `Desktop` | `Tablet` | `Mobile`, and `Open Tab ↗`). Token changes (`accent`, `canvas`, `surface`, `radius`, `colorMode`, `fontPairing`, `cardStyle`) sync instantaneously via same-origin `postMessage` (`rvcms:theme-preview`), while structural changes (`headerStyle`, `heroStyle`, `sectionLayout`, and theme-specific **Theme Settings**) refresh cleanly via authenticated admin/editor-only `?rvcms_theme_draft=` without saving to the database. Customizations are stored **per theme ID**, so switching back and forth never wipes your settings.
5. **Export / Import JSON Presets:** Export any theme's customization as a versioned `.json` preset file and import it into another environment (staging → production).
6. **AI Theme Designer (`aiAssistantPlugin`):** Click **AI Theme Designer** in `/admin/themes`, describe your brand personality, and AI proposes a matching base theme, color palette, typography, header, hero, and section layout directly inside the Customizer Drawer (`POST /api/cms/plugins/ai-assistant/generate-theme`).

## Per-Page Theme Override & Smart Dark Mode

- **Universal Color Mode (`light` | `dark` | `auto`) & Visitor Toggle:** Every built-in theme (and custom `defineTheme()` theme) ships with both `--rv-light-*` and `--rv-dark-*` surface palettes via `getSiteThemeLightTokens()` / `getSiteThemeDarkTokens()`. `<RVCMSThemeShell />` renders `<RVCMSColorModeToggle />` by default (`showColorModeToggle={true}`), and `apps/web` enables the Light/Dark toggle across all 5 themes, persisting each visitor's choice in `localStorage` (`data-rv-user-scheme`) without affecting admin Live Customizer previews.
- **Per-Page Override:** Add an optional `themeOverride` select field on any `pages` collection (included by default in the `Landing Pages` blueprint and `create-rvcms` `landing` template) and pass `pageThemeOverride` to `resolveSiteThemeForRequest()`. Precedence is: **authenticated `?rvcms_theme=` preview → `pageThemeOverride` → global active theme**.

---

## Rendering Themes in Next.js App Router

Import the pre-compiled pure-CSS stylesheet (zero Tailwind CSS required in your app):

```tsx
// src/app/layout.tsx
import '@rvcms/next/themes.css';
```

Resolve the active (or admin-previewed) theme on the server and wrap your pages with `<RVCMSThemeShell />` and `<RVCMSBlockRenderer />`:

```tsx
// src/app/page.tsx
import {
  RVCMSBlockRenderer,
  RVCMSThemeShell,
  resolveSiteThemeForRequest,
} from '@rvcms/next/themes';
import { cookies } from 'next/headers';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ rvcms_theme?: string }>;
}) {
  const sp = await searchParams;
  const cookieStore = await cookies();
  const cms = await getCMS();

  const [settings, pagesRes, postsRes, theme] = await Promise.all([
    cms.getGlobal('site_settings', { req: { user: null, overrideAccess: true } }),
    cms.find('pages', { where: { slug: { equals: 'home' } }, status: 'published', limit: 1 }),
    cms.find('posts', { status: 'published', limit: 12 }),
    resolveSiteThemeForRequest(cms, {
      searchParams: sp,
      cookieHeader: cookieStore.toString(),
    }),
  ]);

  const homePage = pagesRes.docs[0];

  return (
    <RVCMSThemeShell
      theme={theme}
      siteName={String(settings.siteName ?? 'My Site')}
      tagline={String(settings.tagline ?? '')}
      logoUrl={typeof settings.logoUrl === 'string' ? settings.logoUrl : undefined}
      headerCtaLabel="Open Admin →"
      headerCtaUrl="/admin"
      whatsappNumber={typeof settings.whatsappNumber === 'string' ? settings.whatsappNumber : undefined}
      whatsappMessage={typeof settings.whatsappMessage === 'string' ? settings.whatsappMessage : undefined}
      socialLinks={{
        instagram: typeof settings.instagramUrl === 'string' ? settings.instagramUrl : undefined,
        tiktok: typeof settings.tiktokUrl === 'string' ? settings.tiktokUrl : undefined,
        linkedin: typeof settings.linkedinUrl === 'string' ? settings.linkedinUrl : undefined,
        youtube: typeof settings.youtubeUrl === 'string' ? settings.youtubeUrl : undefined,
        email: typeof settings.contactEmail === 'string' ? settings.contactEmail : undefined,
      }}
    >
      <RVCMSBlockRenderer
        blocks={homePage?.sections ?? []}
        theme={theme}
        posts={postsRes.docs}
      />
    </RVCMSThemeShell>
  );
}
```

### Business Essentials Helpers (`@rvcms/next/themes`)

`<RVCMSThemeShell />` supports optional **logo**, **floating WhatsApp button** (`08...` is normalized to `628...`), and **footer social links** (`@handle`, `mailto:`, safe `http(s)` URLs). For analytics scripts in `src/app/layout.tsx`, use `sanitizeGaMeasurementId()` (`/^G-[A-Z0-9]{6,16}$/`) and `sanitizeMetaPixelId()` (`/^\d{8,20}$/`) with Next.js `next/script` rather than raw `<script>` tags.

> **Preview Security:** `resolveSiteThemeForRequest()` only honors `?rvcms_theme=<id>` when the request includes a valid session belonging to an `admin` or `editor` user. Anonymous visitors and `viewer` accounts always see the active database theme.

---

## Level-2 Component Overrides

Want a bespoke hero or pricing table while keeping every other block powered by the theme engine? Pass a `components` map to `<RVCMSBlockRenderer />`:

```tsx
<RVCMSBlockRenderer
  blocks={page.sections}
  theme={theme}
  posts={posts}
  components={{
    hero: ({ block, theme }) => (
      <section className="my-custom-hero" style={{ background: theme.tokens.surface }}>
        <h1>{String(block.headline ?? '')}</h1>
      </section>
    ),
  }}
/>
```

---

## Creating Custom Themes with `defineTheme()`

Register custom themes (or override any built-in theme by matching its `id`) in `rvcms.config.ts`:

```ts
import { defineConfig, defineTheme } from '@rvcms/core';

const nordStudio = defineTheme({
  id: 'nord-studio',
  name: 'Nord Studio',
  description: 'Cool slate Nordic aesthetic for developer teams.',
  category: 'custom',
  tokens: {
    canvas: '#eceff4',
    surface: '#ffffff',
    surfaceAlt: '#e5e9f0',
    ink: '#2e3440',
    muted: '#4c566a',
    subtle: '#7b88a1',
    border: '#d8dee9',
    accent: '#5e81ac',
    accentInk: '#ffffff',
    radius: 12,
    maxWidth: 1140,
  },
  layout: {
    colorMode: 'light',
    fontPairing: 'modern',
    headerStyle: 'sticky',
    heroStyle: 'clean-centered',
    cardStyle: 'bordered',
    footerStyle: 'minimal',
  },
  settings: [
    {
      key: 'showHeroMeta',
      label: 'Show Hero Metadata Strip',
      type: 'boolean',
      defaultValue: true,
    },
  ],
});

export default defineConfig({
  db,
  themes: [nordStudio],
  defaultSiteTheme: 'editorial-paper',
  // ...
});
```

All hex colors, radius bounds (`0–32`), maxWidth bounds (`640–1600`), layout enums, and setting keys (including prototype-key blocking) are strictly validated by `defineTheme()`.

---

## REST API Reference

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/cms/site-themes` | Public (`?theme=` requires `admin`/`editor`) | Returns `{ themes, activeThemeId, customizationsByTheme, resolved }`. |
| `PATCH` / `PUT` | `/api/cms/site-themes` | `theme` permission | Switch `activeThemeId`, update `customization` for `themeId`, `resetCustomization`, or `resetAll`. Triggers Next.js layout revalidation. |
| `GET` | `/api/cms/site-themes/export` | `theme` permission | Exports `{ version: 1, themeId, customization, exportedAt }` JSON preset. |
| `POST` | `/api/cms/site-themes/import` | `theme` permission | Validates and imports a preset JSON (`activate` defaults to `true`). |
