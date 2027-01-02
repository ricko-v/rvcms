# Changelog

All notable changes to `rvcms` are documented here.

## [0.6.0] - 2027-01-02

### Added
- **Visual Page Studio (`@rvcms/next@0.6.0`, `create-rvcms@0.6.0`)**: Added a Framer/Shopify-style full-screen 3-panel visual page builder (default in Simple Mode for collections with `blocks`, with a 1-click toggle to Form Editor) featuring drag-and-drop Section Layers, `+ Add Section` gallery modal, **Integrated Theme Switcher** (`Entire Website` vs `This Page Only`, AI Theme Designer, and declarative `themeDirty` tracking), collapsible/auto-collapsing responsive side panels, single-row top bar with `EN / ID` localized field unwrapping + locale switcher, authentic `Desktop | Tablet | Mobile` preview frames (`data-rv-studio-viewport`), and hidden floating preview banners inside Studio.
- **Inline Click-to-Edit Text & 1-Click Photo Replace (`@rvcms/next@0.6.0`)**: Added plain-text `<RVCMSInlineEditable />` editing directly on the canvas (zero `contentEditable` overhead on public RSC pages) across Hero, Split, CTA, Features, Stats, Testimonials, FAQ, and section headings, plus 1-click `Change Photo` / `Ganti Foto` Media Picker pills on Hero, Split, and CTA images.
- **Per-Section Free Style (`_style`, `@rvcms/core@0.6.0`, `@rvcms/next@0.6.0`)**: Extended every block Zod schema and generated TypeScript block type with optional validated `_style` (`bgColor`, `textColor`, `accentColor`, `paddingY`, `align`, `hidden`). Added pure client theme helpers (`packages/next/src/themes/pure.ts`), high-contrast custom `textColor` inheritance for subtitles/paragraphs across all themes, and `Center`/`Left` alignment support across all Hero layout variants (including `rv-hero-poster`, `rv-hero-split`, and `rv-hero-corporate`).
- **Contextual AI Copilot per Section (`@rvcms/core@0.6.0`, `@rvcms/next@0.6.0`)**: Added `POST /api/cms/plugins/ai-assistant/edit-block` (`AiEditBlockResult`, `sanitizeAiBlockStyle()`, image URL preservation unless removal is explicitly requested, `'edit-block'` quota/usage metering), `api.aiEditBlock()`, floating toolbar `⚡` shortcut, and Right Inspector `AI` tab with localized Quick Ideas chips, tone selector, 1-click **Undo**, and **Insert New Section Below with AI**.

### Security
- **Strict `_style` & Inline-Edit Sanitization (`@rvcms/core@0.6.0`, `@rvcms/next@0.6.0`)**: Enforced strict hex regex and enum validation on `_style` in both Zod validation and `sanitizeAiBlockStyle()`, and stripped pasted HTML in `<RVCMSInlineEditable />` to plain text only.
- **AI `edit-block` Guardrails (`@rvcms/core@0.6.0`)**: Enforced RBAC `allowedRoles`, prompt and section payload size bounds, per-user rate limiting, `checkQuota` (`429 TOO_MANY_REQUESTS`), and `onUsage` metering on `POST /api/cms/plugins/ai-assistant/edit-block`.

## [0.5.0] - 2027-01-02

### Added
- **Simple Mode vs Developer Mode, `ID / EN` Localization & Quick Start Checklist (`@rvcms/next@0.5.0`)**: Added `AdminUiPrefsProvider` / `useAdminUiPrefs()` defaulting to non-technical `simple` mode (hiding 9 developer routes behind a pinned **Developer Mode** switch), SSR-safe `localStorage` persistence, a wider non-collapsing desktop sidebar (`260px`) with proper `Design & Media` / `Tampilan & Media` group labeling, an `ID / EN` Admin UI language switcher covering the Admin Shell, Dashboard (including analytics sub-labels), **Collection List** (with friendly localized column headers), **Media Library**, **Site Themes** (fixing a hook-order issue), **Document Editor**, and **Menus**, plus a dismissible 4-step live-progress Quick Start Checklist on the Dashboard.
- **Public `Main Navbar` Wiring & Simplified Menu Manager (`@rvcms/core@0.5.0`, `@rvcms/next@0.5.0`, `create-rvcms@0.5.0`)**: Added `resolveSiteNavLinks()` (`@rvcms/next/themes`) and `openInNewTab` support on `<RVCMSThemeShell />`, wired `Main Navbar` (`location: 'frontend'`) across all 4 `create-rvcms` `landing` pages (`page.tsx`, `[slug]/page.tsx`, `posts/page.tsx`, `posts/[slug]/page.tsx`), removed the confusing `/admin` link from default seeded `Main Navbar` items (now `Home` & `Posts`), and hid admin-only options (`Global`, `System Page`, `Admin Sidebar`) from public menu editing in Simple Mode with a Quick Page Picker.
- **1-Click Business Starters ("Zero Blank Screen", `@rvcms/next@0.5.0`)**: Added a controlled Starter Wizard Modal with 4 bilingual (`ID`/`EN`) presets (`company-profile`, `saas-product`, `cafe-fnb`, `portfolio-agency`) that safely creates a separate Draft when a `home` page already exists (unless overwrite is explicitly checked), using root-relative header CTA anchors (`/#...`) so navigation works cleanly from `/posts`.
- **Business Essentials & Auto-Compress Large Photos (`@rvcms/next@0.5.0`, `create-rvcms@0.5.0`)**: Added Logo/Favicon dynamic `generateMetadata()`, Floating WhatsApp CTA (`sanitizeWhatsAppNumber` normalizing `08...` → `628...`), Footer Social Links (`sanitizeSocialLinks`), and optional GA4 / Meta Pixel `next/script` integration (`sanitizeGaMeasurementId`, `sanitizeMetaPixelId`) to `<RVCMSThemeShell />` and `create-rvcms` `site_settings`. Added `Auto-optimize > 1.5 MB` (default on) browser WebP auto-compression (`max 1600px`) inside Media Library and expanded `MediaUrlFieldInput` auto-detection to cover `faviconUrl`.
- **Auto SEO & Themed `/posts` Archive (`create-rvcms@0.5.0`)**: Generated `src/app/sitemap.ts` (`generateRVCMSSitemap`), `src/app/robots.ts` (`generateRVCMSRobots`), `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.example`, and a themed `src/app/posts/page.tsx` blog index inside `<RVCMSThemeShell />` for the `landing` starter.
- **SaaS Multi-Tenant Routing & Quota Guardrails (`@rvcms/core@0.5.0`, `@rvcms/next@0.5.0`)**: Enabled request-aware factories in `createRVCMSRouteHandlers((request: Request) => Promise<RVCMS> | RVCMS)`, added media storage quotas (`media: { maxTotalBytes, maxFileSize, checkQuota }`, `cms.media.getStorageUsage()`, returning `413 STORAGE_QUOTA_EXCEEDED` on `upload()`, `requestPresignedUpload()`, and `confirmPresignedUpload()`), and added `checkQuota` (`429 TOO_MANY_REQUESTS`) and `onUsage` metering hooks across all 7 mutating AI endpoints in `aiAssistantPlugin`.
- **CLI `.env.local` & `.env` Auto-Loader (`@rvcms/cli@0.2.0`)**: Added zero-dependency `loadDotEnvFiles()` with standard precedence (`shell env > .env.local > .env`) so `rvcms db:sync`, `schema:check`, `generate:types`, and `seed` automatically read project env vars.

### Security
- **Sanitized Business Embeds & Analytics IDs (`@rvcms/next@0.5.0`)**: Enforced strict validation on WhatsApp numbers, social links (`@handle`, `mailto:`, safe `http(s)` URLs), GA4 Measurement IDs (`/^G-[A-Z0-9]{6,16}$/`), and Meta Pixel IDs (`/^\d{8,20}$/`), rendering analytics exclusively via Next.js `next/script` rather than raw React `<script>` tags.
- **Multi-Tenant & Quota Enforcement (`@rvcms/core@0.5.0`)**: Enforced server-side storage quotas across both server-proxied and presigned upload flows, and per-request AI quota checks prior to invoking upstream providers.

## [0.4.1] - 2027-01-01

### Added
- **Universal Light / Dark Mode Toggle on Every Theme (`@rvcms/core@0.4.1`, `@rvcms/next@0.4.1`, `apps/web`)**: Exported `getSiteThemeLightTokens()` alongside `getSiteThemeDarkTokens()`, always emitted both `--rv-light-*` and `--rv-dark-*` palettes in `getThemeHtmlProps()`, added `<RVCMSColorModeToggle />` (enabled by default in `<RVCMSThemeShell showColorModeToggle={true} />` with `data-rv-user-scheme` + `localStorage` persistence and admin preview isolation), and enabled the Light/Dark toggle across all 5 built-in themes in `apps/web`.

### Changed
- **Curated Built-in Themes (`@rvcms/core@0.4.1`, `@rvcms/next@0.4.1`, `create-rvcms@0.4.1`)**: Removed `minimal-writer` (`minimalWriterTheme`) from `DEFAULT_SITE_THEMES` so the built-in gallery focuses on the 5 strongest modular themes (`editorial-paper`, `saas-obsidian`, `boutique-commerce`, `swiss-studio`, `clean-corporate`). Custom themes using `sectionLayout: 'single-column'` remain supported via `defineTheme()`.

### Fixed
- **Theme CSS Specificity & Contrast (`@rvcms/core@0.4.1`, `@rvcms/next@0.4.1`)**: Scoped base anchor reset to `:where(.rv-theme-root) a` and qualified `.rv-theme-root .rv-btn`, `.rv-btn-outline`, `.rv-brand`, `.rv-nav-link`, `.rv-footer-link`, and `.rv-tiptap-content a` so button/link colors never fall back to dark inherited text; increased `.rv-card-item.rv-pricing-featured` specificity to beat `glass`/`minimal` card surfaces in both light and dark/auto-dark modes; and auto-computed readable `accentInk` (`#ffffff` vs `#0b1220`) whenever `customization.accent` is overridden in `resolveSiteTheme()`.
- **Legacy `globals.css` Collision & Themed Blog Page (`create-rvcms@0.4.1`)**: Removed ~1,700 lines of legacy light-only `.rv-*` rules from generated `src/app/globals.css` so `@rvcms/next/themes.css` controls all theme and dark-mode styling cleanly, and wrapped generated `src/app/posts/[slug]/page.tsx` inside `<RVCMSThemeShell>` using the new `.rv-article*` classes.

## [0.4.0] - 2027-01-01

### Added
- **Official MySQL / MariaDB Adapter (`@rvcms/db-mysql@0.1.0`)**: Added a full Drizzle ORM + `mysql2` pool adapter supporting MySQL 8/9 and MariaDB (`VARCHAR(191)` PK, `LONGTEXT`, `DATETIME(3)`, `JSON`, `InnoDB` `utf8mb4_unicode_ci`), all 12 query operators including JSON dot-paths, additive `information_schema` `syncSchema()`, `ER_DUP_ENTRY` → `ConflictError` mapping, and `create-rvcms --db mysql` integration (including `serverExternalPackages: ['mysql2']` in generated `next.config.ts`). Verified against live MySQL 9.4.0 with 17/17 tests including all 11 official database adapter contract tests.
- **AI Schema Architect (`@rvcms/core@0.4.0`, `@rvcms/next@0.4.0`)**: Added `POST /api/cms/plugins/ai-assistant/generate-schema` (`create` and `extend` modes) with `sanitizeGeneratedSchema()`, plus **AI Schema Architect** and **AI Suggest Fields** human-in-the-loop review modals in `/admin/content-types`.
- **Zero-Dependency Interactive Arrow-Key Select Wizard (`create-rvcms@0.4.0`)**: Replaced typed text prompts with a pure Node.js raw-mode ANSI prompt engine (`src/prompts.ts`: `promptSelect`, `promptConfirm`, `promptText`, `PromptCancelledError`) supporting arrow/`j`/`k`/`Home`/`End`/digit-shortcut navigation, clean visual line wrapping & cursor restoration, and `Ctrl+C` / `Esc` cancellation (exit code `130`).

### Changed
- **Curated Starter Scope (`create-rvcms@0.4.0`)**: Restricted CLI starter selection to the tested `landing` starter (6 built-in themes, 12 blocks, blog, visual editing) and added interactive package manager selection (`pnpm`, `npm`, `yarn`, `bun`).

### Security
- **MySQL Adapter Hardening (`@rvcms/db-mysql@0.1.0`)**: Added `assertSafeMySqlUri()` (blocking non-`mysql:`/`mysql2:` protocols, `multipleStatements=true`, `localInfile`/`allowLoadLocalInfile`, and `LOCAL_FILES` flags), `multipleStatements: false` default, SHA-256 index name truncation (`<= 64` chars), prototype-key segment blocking (`__proto__`/`constructor`/`prototype`), `MAX_WHERE_DEPTH = 12`, empty `update()` guard, and `mysql2` in the admin client bundle purity check.
- **AI Schema Architect Hardening (`@rvcms/core@0.4.0`)**: Enforced RBAC `allowedRoles`, per-user rate limiting, `maxInputChars` bounds, pre-normalization reserved/prototype field-name blocking, `relationTo` allowlisting, and safe relative `previewPath` validation.

## [0.3.1] - 2026-12-31

### Added
- **WordPress-Style Live Split Customizer (`/admin/themes`, `@rvcms/next@0.3.1`, `@rvcms/core@0.3.1`)**: Upgraded the Theme Customizer Drawer into a full split-screen workspace with controls on the left and a live responsive iframe preview (`Home /` | `Blog /posts`, `Desktop` | `Tablet` | `Mobile`, `Open Tab ↗`) on the right. Token changes (`accent`, `canvas`, `surface`, `radius`, `colorMode`, `fontPairing`, `cardStyle`) sync instantaneously via same-origin `postMessage` (`rvcms:theme-preview`), while structural changes (`headerStyle`, `heroStyle`, `sectionLayout`, and server-rendered theme settings) refresh cleanly via `?rvcms_theme_draft=` without saving to the database.

### Fixed
- **Universal `Color Mode` (`light`, `dark`, `auto`) Across All Themes (`@rvcms/core@0.3.1`, `@rvcms/next@0.3.1`, `apps/web`)**: Added luminance-aware dark/light surface palette adaptation (`hexLuminance`, `isDarkHex`, `getSiteThemeDarkTokens`) in `resolveSiteTheme()`, explicit `colorScheme` & `--rv-dark-*` variables in `getThemeHtmlProps()`, `@media (prefers-color-scheme: dark)` support in `themes.css`, mode-driven `--pub-*` overrides in `apps/web/src/app/globals.css`, and live Customizer/mini-mockup adaptation that clears opposing stale `canvas`/`surface` overrides.
- **Featured Article Cover Height (`apps/web`, `@rvcms/next@0.3.1`)**: Constrained tall portrait cover images on the featured card in `editorial-rows` (`md:h-72` in `apps/web`, `18rem` in `themes.css`) and on `/posts` spotlight cards (`lg:h-80`) so rows remain balanced.
- **Theme Gallery Metadata Label (`@rvcms/next@0.3.1`)**: Displayed customized `colorMode · fontPairing` values on each theme card in `/admin/themes` instead of static defaults.

### Security
- **Draft Theme Preview & `postMessage` Hardening (`@rvcms/core@0.3.1`, `@rvcms/next@0.3.1`)**: Gated `rvcms_theme_draft` strictly to authenticated `admin`/`editor` sessions with a 4 KB length cap and `sanitizeSiteThemeCustomization()`. Validated `rvcms:theme-preview` same-origin messages against a strict CSS-variable allowlist, hex/px regexes, and layout enum sets.

## [0.3.0] - 2026-12-31

### Security
- **Theme Token, Layout & Prototype Hardening (`@rvcms/core@0.3.0`)**: Enforced strict validation on theme definitions and customizations (`SITE_THEME_HEX_REGEX`, `radius 0–32`, `maxWidth 640–1600`, strict allowlists for fonts/headers/heroes/cards/section layouts/color modes), blocked `__proto__`, `constructor`, and `prototype` keys across `defineTheme()`, `sanitizeSiteThemeCustomization()`, and `getSiteThemeState()`, and bounded `siteName` (`120` chars) plus validated `currentThemeId` in `POST /generate-theme`.
- **RBAC, Preview Guard & Preset Import Limits (`@rvcms/next@0.3.0`)**: Restricted `?rvcms_theme=` and `?theme=` previews to authenticated `admin`/`editor` users, protected `PATCH/PUT /api/cms/site-themes`, `GET /api/cms/site-themes/export`, and `POST /api/cms/site-themes/import` with `theme` RBAC permission checks and CSRF origin verification, and added a 256 KB client-side file size limit on JSON preset imports.
- **Safe URL & Media Rendering (`@rvcms/next@0.3.0`, `apps/web`)**: Sanitized links and media URLs via `safeThemeHref()` and `safeThemeMediaUrl()` (blocking `javascript:`, `data:`, `//evil.com`, and `/\evil.com`) across `<RVCMSBlockRenderer />`, `<RVCMSThemeShell />`, `MediaUrlFieldInput` (inline Pick Media preview), and `apps/web` (`SiteShell` + `BlockRenderer`). Rendered CTA background images with `<img>` + scrim overlay instead of CSS `url(...)`.

### Added
- **Optional Section Block Images & Extended Inline Pick Media (`@rvcms/next@0.3.0`, `apps/web`, `create-rvcms@0.3.0`)**: Added optional image support to `hero` (`imageUrl`, `imageAlt`), `features.items` (`imageUrl`, `imageAlt`), `testimonials.items` (`avatarUrl`), and `cta` (`backgroundImageUrl`) across Schema Studio blueprints, `@rvcms/next/themes`, `apps/web`, and `create-rvcms` `landing` template, and expanded `MediaUrlFieldInput` auto-detection to cover `avatarUrl`, `backgroundImageUrl`, `thumbnailUrl`, and `logoUrl`.
- **Core Public Site Theme System (`@rvcms/core@0.3.0`)**: Added `defineTheme()`, strict token/layout/settings validation (hex colors, radius `0–32`, maxWidth `640–1600`, prototype-key blocking), `DEFAULT_SITE_THEMES` with **6 built-in themes** (`editorial-paper`, `saas-obsidian`, `boutique-commerce`, `swiss-studio`, `clean-corporate`, `minimal-writer`), `themes` / `defaultSiteTheme` config support, database persistence under `__rvcms_site_theme` (`listSiteThemes()`, `getSiteThemeState()`, `getResolvedSiteTheme()`, `updateSiteTheme()`, `exportSiteThemePreset()`, `importSiteThemePreset()`), audit trail logging (`site_theme_change`), default `/themes` admin menu entry, and OpenAPI 3.1 `Site Themes` documentation.
- **Public Theme REST API (`@rvcms/next@0.3.0`)**: Added `GET/PATCH /api/cms/site-themes`, `GET /api/cms/site-themes/export`, and `POST /api/cms/site-themes/import` with `theme` RBAC permission checks, admin/editor-only `?theme=` preview support, and automatic Next.js `revalidatePath('/', 'layout')`.
- **Theme Engine Subpath & Pre-Compiled Pure CSS (`@rvcms/next/themes`, `@rvcms/next/themes/client`, `@rvcms/next/themes.css`)**: Added server-safe `resolveSiteThemeForRequest()` (admin/editor-only `?rvcms_theme=` preview guard), `getThemeHtmlProps()`, `<RVCMSThemeShell />`, `<RVCMSBlockRenderer />` (all 12 standard blocks with Level-2 React component overrides and `data-rvcms-block` visual editing hooks), `RVCMSTipTapContent`, `RVCMSGalleryLightbox` (`<dialog closedby="any">` + Safari fallback), `RVCMSFormEmbed`, `RVCMSThemePreviewBanner`, and scoped pure-CSS styling for all 6 themes (no Tailwind CSS required).
- **WordPress-Style `/admin/themes` Studio (`@rvcms/next/admin`)**: Added Theme Gallery Grid with live mini-mockup previews, category filter & search, responsive **Live Preview Modal** (`Desktop | Tablet | Mobile` with 1-click Activate), controlled **Theme Customizer Drawer** (accent/canvas/surface colors, radius, font pairing, color mode, header/hero/card/section-layout styles, dynamic theme settings, Reset Defaults), **AI Theme Designer** modal (`POST /api/cms/plugins/ai-assistant/generate-theme`), and **JSON Preset Export/Import**.
- **6 Distinct Structural Theme Layouts & Per-Page Override (`@rvcms/core@0.3.0`, `@rvcms/next@0.3.0`, `apps/web`, `create-rvcms@0.3.0`)**: Added `headerStyle` (`sticky`, `floating`, `centered`, `minimal`, `swiss-bar`), `sectionLayout` (`classic-grid`, `bento`, `editorial-rows`, `swiss-grid`, `corporate-split`, `single-column`), `pageThemeOverride` support in `resolveSiteThemeForRequest()`, Smart Dark-Mode Toggle (`colorMode: 'auto'` only), and removed redundant color/`fontPairing` fields from `site_settings` so `/admin/themes` is the single source of truth.
- **Documentation (`docs/themes.md`)**: Added the Site Themes guide wired into the static Astro docs site (`v0.3.0`).

### Changed
- **Demo App & Starter Scaffolder (`apps/web`, `create-rvcms@0.3.0`)**: Wired `resolveSiteThemeForRequest()` and live `data-rvcms-theme` styling into `apps/web` (`SiteShell`, `/`, `/:slug`, `/posts`, `/posts/:slug`) preserving EN/ID localization, Dark Mode, and Visual Editing. Updated `create-rvcms@0.3.0` to target `@rvcms/core@^0.3.0` & `@rvcms/next@^0.3.0`, import `@rvcms/next/themes.css`, and render `landing` pages through `<RVCMSThemeShell />` and `<RVCMSBlockRenderer />`.

## [0.2.1] - 2026-12-30

### Changed
- **12 Standard Page Sections in `landing` Template (`create-rvcms@0.2.1`)**: Expanded `src/cms/rvcms.config.ts` and `src/components/landing-blocks.tsx` from 4 starter blocks (`hero`, `features`, `faq`, `cta`) to all 12 standard blocks matching `apps/web` and Schema Studio (`hero`, `features`, `stats`, `split`, `testimonials`, `richtext`, `pricing`, `posts`, `gallery`, `faq`, `form`, `cta`), with `previewPath: '/posts/:slug'` on `posts` and `headerCtaLabel`/`headerCtaUrl`/`footerText` in `site_settings`.
- **Editorial Studio Typography & Pure-CSS Design System (`create-rvcms@0.2.1`)**: Loaded `Instrument_Serif`, `Plus_Jakarta_Sans`, and `JetBrains_Mono` via `next/font/google` in generated `src/app/layout.tsx` (default `#f6f1e9` warm paper canvas) and upgraded `src/app/globals.css` with a Tailwind-free pure-CSS design system matching `apps/web` (`localhost:3000`): sticky translucent header, editorial footer, dot-matrix hero aura, dark obsidian pricing/CTA highlights, rotating `<details>` FAQ accordion (`::details-content`), and deferred `:user-invalid` form validation.

### Added
- **Gallery Lightbox & Dynamic Form Embed (`create-rvcms@0.2.1`)**: Added `src/components/gallery-lightbox.tsx` (native `<dialog closedby="any">` with Safari backdrop fallback and keyboard navigation), `src/components/dynamic-form-embed.tsx` (honeypot protection, `useId()` accessibility, and `autocomplete` hints), and `src/app/posts/[slug]/page.tsx` (full TipTap rich text renderer + `readingTimeMinutes`) to the `landing` template.

## [0.2.0] - 2026-12-30

### Security
- **AI Plugin RBAC & Secret Redaction (`@rvcms/core@0.2.0`)**: Added `allowedRoles` enforcement (default `['admin', 'editor', 'author']`, returning `403` for read-only `viewer` users) across all 5 mutating AI routes, bounded `prompt` length to `maxInputChars` on `/generate-blocks`, validated `baseUrl` scheme (`http://`/`https://`), pruned expired rate-limit buckets, and redacted API keys/Bearer tokens (`AIza...`, `sk-...`, `Bearer ...`) in upstream error messages.
- **Plugin Route & Markdown Link Hardening (`@rvcms/core@0.2.0`)**: Hardened `matchPluginRoute()` to reject URL-encoded path traversal (`%2e%2e`, encoded slashes/backslashes) and rejected backslash URLs (`/\evil.com`) in `markdownToTipTapDoc()`.
- **Visual Editing Bridge Hardening (`@rvcms/next@0.2.0`)**: Validated `accentColor` against strict hex regex and escaped CSS attribute selector values via `CSS.escape()` inside `VisualEditingBridge`.
- **CSV Formula Injection Protection (`@rvcms/core@0.2.0`)**: Neutralized spreadsheet formula triggers (`=`, `+`, `@`, `\t`, `\r`, non-numeric `-`) inside `escapeCsvCell()`.
- **Query Prototype & Recursion Guards (`@rvcms/core@0.2.0`)**: Blocked `__proto__`, `constructor`, and `prototype` segments with `hasOwnProperty` checks in `getValueByPath()` and enforced maximum `where` nesting depth (`12`) in `normalizeFindQuery()` and `matchesWhere()`.
- **Request Body Size Limits (`@rvcms/next@0.2.0`)**: Added strict size caps in `readJsonBody()` / `readBoundedText()` (default **2 MB**, **25 MB** for `/system/restore` and `/import`), returning `413 PAYLOAD_TOO_LARGE`.
- **Redirect Proxy & Security Headers (`@rvcms/next@0.2.0`, `apps/web`, `create-rvcms@0.2.0`)**: Added `pathname.length <= 512` and optional `internalOrigin` to `createRVCMSRedirectProxy()`, and added `poweredByHeader: false`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, and `Permissions-Policy` headers in `apps/web/next.config.ts` and `create-rvcms` templates.

### Changed
- **Starter Templates (`create-rvcms@0.2.0`)**: Updated generated `minimal`, `blog`, and `landing` templates to `@rvcms/core@^0.2.0` & `@rvcms/next@^0.2.0`, enabled `seoFieldsPlugin()`, `readingTimePlugin()`, and `aiAssistantPlugin()` out of the box, added optional AI env vars to `.env.example`, wired `VisualEditingBridge` + `rvcmsBlockProps()` into the `landing` template, and displayed `readingTimeMinutes` on `blog` post pages.

### Added
- **Official AI Content Assistant Plugin (`aiAssistantPlugin`, `@rvcms/core`, `@rvcms/next/admin`)**: Added zero-dependency AI plugin supporting Gemini (`GEMINI_API_KEY` via `x-goog-api-key` header, `thinkingConfig: { thinkingBudget: 0 }` on `gemini-2.5-flash`), OpenAI-compatible APIs (`OPENAI_API_KEY`, `RVCMS_AI_BASE_URL`, `RVCMS_AI_MODEL`), and custom `complete()` handlers with per-user rate limiting and no hardcoded default `maxOutputTokens` cap (optional `maxOutputTokens` setting). Mounts `/api/cms/plugins/ai-assistant/{status,generate-blocks,generate-content,generate-seo,summarize,translate}`, adds safe Markdown ↔ TipTap JSON utilities (`markdownToTipTapDoc`, `tipTapDocToMarkdown`, `appendTipTapDocs`) + `sanitizeGeneratedBlocks()`, and adds an **AI Assist** dropdown with **AI Page Section Builder** & **AI Rich Text Writer** modals in Document Editor (**Build Page Sections**, **Write / Improve Content**, **Generate SEO Meta**, **Summarize Excerpt**, **Translate EN → ID** including rich text).
- **Interactive Visual Editing / 2-Way Block Sync (`@rvcms/next/visual-editing`, `@rvcms/next/admin`, `apps/web`)**: Added zero-dependency same-origin `VisualEditingBridge`, `rvcmsBlockProps()`, and `appendVisualEditingParam()`. Clicking a section in the Split-Screen Live Preview expands, scrolls to, and highlights the matching block in the editor; clicking a block header or **Locate in Live Preview** button scrolls and highlights the section in the preview. Includes a live **Visual Sync** badge and **Click to Edit / Browse** toggle.
- **Official Plugin Architecture (`@rvcms/core`, `@rvcms/next`)**: Added `plugins: [...]` support in `defineConfig()` / `resolveConfig()`, `definePlugin()`, `normalizePluginRoutePath()`, and `matchPluginRoute()`. Plugins can extend config/schemas via `extendConfig()`, augment dynamic Schema Studio collections via `extendCollection()`, run `onInit(cms)` and LIFO `onClose(cms)` lifecycle hooks, mount custom REST routes under `/api/cms/plugins/<name>/*` (with `requireAuth` / `requireAdmin`, CSRF protection, and path-traversal safety), appear in `getSchemaSummary()` / `getSystemDiagnostics()` / OpenAPI 3.1 (`Plugins` tag), and render in the new **Installed Plugins** card in `/admin/system`.
- **Built-in Official Plugins (`@rvcms/core`)**: Added `seoFieldsPlugin()` (idempotent `metaTitle`, `metaDescription`, `ogImage`, `noIndex` sidebar fields + auto-populate `beforeChange` hook) and `readingTimePlugin()` (read-only `readingTimeMinutes` field computed from TipTap JSON or plain/HTML text via `estimateReadingTimeMinutes()`).
- **Documentation (`docs/plugins.md`)**: Added the Plugin System guide wired into the static Astro documentation site.

## [0.1.3] - 2026-12-29

### Changed
- **Built-in Studio Theme Presets (`@rvcms/core@0.1.2`, `@rvcms/next@0.1.3`)**: Promoted **Studio Light**, **Obsidian Dark**, **Studio Compact**, and **Warm Paper** (`editorial`) into `DEFAULT_THEME_PRESETS` and the Admin UI fallback theme, with `siderBg` / `headerBg` automatically matching preset container colors (e.g. `#fdfaf5` in Warm Paper).

### Fixed
- **Ant Design `useForm` Warning (`@rvcms/next@0.1.3`)**: Eliminated `Warning: Instance created by useForm is not connected to any Form element` by removing premature `resetFields()` / `setFieldsValue()` calls when modals are unmounted in `AccountSecurityModal`, `RedirectsView`, and `WebhooksView`.

## [0.1.2] - 2026-12-29

### Added
- **Admin UI Appearance Settings (`@rvcms/core@0.1.1`, `@rvcms/next@0.1.2`)**: Separate, database-persisted Admin UI appearance customization stored in `__rvcms_admin_settings` (`getAdminAppearance()`, `updateAdminAppearance()`, `PATCH /api/cms/theme`, and `GET /api/cms/schema`). Includes a live-preview **Appearance** modal in the Admin top bar to customize base theme preset, primary accent color, corner radius, optional sidebar/header background colors, and Admin brand title/logo independently from public `site_settings`.
- **Fixed Scrollable Admin Sidebar (`@rvcms/next@0.1.2`)**: Pinned full-height (`100dvh`) sticky sidebar with independent menu scroll (`overscroll-behavior: contain`), thin theme-matched scrollbar, pinned logo header, and sticky top header bar.
- **Project Scaffolder (`create-rvcms@0.1.0` → `0.1.2`)**: Zero-dependency CLI wizard (`pnpm create rvcms my-app` / `npx create-rvcms my-app`) supporting `minimal`, `blog`, and `landing` starter templates, SQLite/PostgreSQL, Local/S3 storage, Console/SMTP email, automatic package-manager detection, and pre-configured `@rvcms/next/admin.css`.

### Fixed
- **Global Site Colors (`create-rvcms@0.1.2`)**: Added `accentColor` & `backgroundColor` color picker fields to `site_settings` in all 3 starter templates (`minimal`, `blog`, `landing`), injected `--accent` and `--bg` globally in `src/app/layout.tsx` (with `safeHex` validation & prerender-safe `try/catch`), and updated template dependency ranges to `@rvcms/core@^0.1.1` and `@rvcms/next@^0.1.2`.
- **Rich-Text Theme Tokens (`apps/web`)**: Replaced hardcoded hex colors in `TipTapRenderer` with public CSS variables (`--site-accent`, `--pub-*`) so article links, inline code, blockquotes, and borders follow `site_settings.primaryColor` & dark mode.
- **`create-rvcms@0.1.1`**: Sanitized inherited `npm_config_*` / `npm_lifecycle_*` environment variables (including `npm_config_allow_scripts` leaked by `npm create`/`npx` in npm 11+) before spawning `<pm> install`, preventing `EALLOWSCRIPTS` failures during project scaffolding.

## [0.1.1] - 2026-12-29

### Fixed
- **Zero-Config Admin UI Styling (`@rvcms/next`)**: Added pre-compiled `@rvcms/next/admin.css` export (`dist/admin/styles.css`) bundling Tailwind v4 utilities, Ant Design v6 CSS layer order, theme token mappings (`--color-canvas`, `--color-surface`, `--color-border`, etc.), and TipTap prose styles so `/admin` renders cleanly in host apps even without Tailwind CSS configured.
- **CLI `init` Template (`@rvcms/cli`)**: Updated the generated `src/app/(rvcms)/admin/layout.tsx` template to import `@rvcms/next/admin.css`.

## [0.1.0] - 2026-12-29

### Security
- **Webhook SSRF Protection**: Added server-only URL/IP/DNS validation (`validateWebhookUrl`, `assertPublicWebhookDns`, `isPrivateIpAddress`), blocked private/loopback/link-local/metadata hosts by default (opt-in `allowPrivateWebhookUrls`), and set `redirect: 'error'` on dynamic webhook deliveries.
- **Media Stored XSS Protection**: Blocked active MIME/extension uploads (`text/html`, `javascript`, `xml`, `.html`, `.htm`, `.js`, `.php`, etc.) by default in `MediaService`, added `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox` on all streamed media responses, and forced `Content-Disposition: attachment` for non-inline-safe types (including `image/svg+xml`).
- **Auth, Rate Limiting & CSRF Hardening**: Removed `sent` account-enumeration field from `POST /api/cms/auth/forgot-password`, added `trustProxy` (default `false`) to prevent `X-Forwarded-For` / `X-Forwarded-Host` spoofing, added per-account + per-IP login limits and `authMutationLimiter` on `reset-password`, `change-password`, and `2fa/enable` & `2fa/disable`, and tightened `verifyCsrfOrigin` (`same-site` + optional `requireOrigin`).
- **RBAC & Redirect/Link Sanitization**: Restricted `analytics_events.delete` to `admin`, restricted `document_comments` `update`/`delete` to `admin` or comment author, enforced `validateSafeRedirectUrl` / `sanitizeRelativeRedirect` across redirects, proxy middleware, and draft routes, and hardened `isSafeHref` in `TipTapRenderer`.
- **Dependency Audit**: Added pnpm `overrides` for `domutils >=4.1.0` and `css-what >=8.1.0` so `pnpm audit --prod` reports zero vulnerabilities across the monorepo.

### Added
- **Universal CMS & Visual Schema Studio**: Dynamic `content_types` system collection with live `CREATE TABLE` / `ALTER TABLE` sync, `/admin/content-types` studio with **6 Starter Blueprints**, recursive `array` & `blocks` support, and **Multi-Layout Collection Views** (`Table | Grid | Kanban` drag-and-drop) with Column Picker & Saved Filter Views.
- **Modular Page Builder & Built-in Site Chrome**:
  - 12 standard blocks: `hero`, `stats`, `features`, `split`, `testimonials`, `richtext`, `pricing`, `posts`, `gallery` (native `<dialog>` lightbox), `faq`, `form`, and `cta`.
  - Visual Block Picker modal with wireframe previews, collapse/expand all, duplicate block, inline `Pick Media` URL input, and built-in AntD `ColorPicker` (`admin: { component: 'color' }`).
  - Shared sticky / minimal / hidden `<SiteShell>` header & footer with mobile drawer, smooth-scroll section anchors, root-level `/:slug` pages, canonical redirect for `homePageSlug`, and 1-click **Set as Homepage**.
- **Brand Identity Studio & Public Dark Mode**: Site Logo, custom Favicon, **Font Pairing** (`editorial`, `modern`, `technical`), and FOUC-free Light / Dark Mode toggle (`<meta name="color-scheme">` + CSS `light-dark()`).
- **SEO Pro, Public Blog & Live Search**:
  - Dynamic `generateMetadata()`, **`/api/og`** image generator (`next/og`), structured **JSON-LD** (`WebSite`, `FAQPage`, `BlogPosting`), **`sitemap.xml`**, **`robots.txt`**, and **`rss.xml`** feeds (`@rvcms/next` SEO helpers).
  - Public **`/posts`** blog archive (inline search, category pills, featured spotlight card, pagination) and public **`⌘K` Live Search** modal (`/api/search`).
  - SERP & Social OG preview card in the document editor.
- **Built-in Privacy-First Analytics**: Cookieless `analytics_events` system collection, rate-limited `POST /api/cms/analytics/track`, `GET /api/cms/analytics/summary`, automatic `form_submit` conversion tracking, `<AnalyticsTracker />` beacon, and interactive `7d / 14d / 30d` Dashboard charts & breakdowns.
- **Website & Growth Suite**:
  - **Form Builder & Submissions** (`/admin/forms`) with drag-and-drop builder, live preview, honeypot spam protection, SMTP alerts, and CSV export.
  - **URL Redirects** (`/admin/redirects`) with 301/302 proxy (`createRVCMSRedirectProxy`), hit counter, loop guard, live tester, and auto-301 prompt on published slug change.
  - **Editorial Notes** (`document_comments`) panel inside the document editor.
  - **System Diagnostics & Full Backup/Restore** (`/admin/system`) with dry-run restore support.
- **Editorial & Media Enhancements**:
  - **Split-Screen Live Preview** (`Desktop | Tablet | Mobile`, locale-synced) and 1-click **`Copy from EN`** localization helper.
  - **Browser Image Crop/Rotate/WebP Optimizer** and **Media Usage Check (`Used In`)** scanner (`GET /api/cms/media/:id/usages`) protecting against broken references on delete.
  - **Dynamic Menu Pro**: Sync with Schema, nested dropdown submenus, Export/Import JSON, and `Editor | Preview by Role`.
- **Developer DX (`@rvcms/client` & API Explorer)**: Zero-dependency isomorphic TypeScript SDK (`packages/client`, pure Web `fetch`) and interactive OpenAPI 3.1 Explorer (`/admin/api-docs`).
- **Admin Security Pro**: **Active Sessions Manager** (`GET/DELETE /auth/sessions`, `POST /auth/sessions/revoke-others`) and optional **TOTP Two-Factor Authentication (RFC 6238)** using `node:crypto` with `TWO_FACTOR_REQUIRED` login challenge.
- **Core Engine (`@rvcms/core`)**: Code-first config, 13 field types with Zod v4 validation, 12-operator Query AST with JSON dot-paths, lifecycle hooks, auto-slug, batched `populate`, RBAC with row-level `WhereClause` access, `AuthService`, `MediaService`, `EmailService`, `MemoryDatabaseAdapter`, browser-safe TypeScript & OpenAPI 3.1.0 generators, RFC-4180 CSV parser/serializer, and runner-agnostic adapter contract test suites.
- **Database Adapters**: `@rvcms/db-sqlite` (LibSQL/SQLite/Turso with safe JSON serialization for legacy plain-text rows) and `@rvcms/db-postgres` (PostgreSQL/Neon/PGlite with native `JSONB` & `TIMESTAMPTZ`).
- **Storage & Email Adapters**: `@rvcms/storage-local`, `@rvcms/storage-s3` (AWS S3, Cloudflare R2, MinIO with SigV4 presigned uploads), and `@rvcms/email-smtp` (Nodemailer).
- **Next.js Integration & Admin UI (`@rvcms/next`)**:
  - Local API (`createLocalCMS`, HMR-safe), catch-all REST handlers (`/api/cms/[...slug]`), Draft Preview routes, Next.js cache revalidation hooks.
  - Ant Design v6 + Tailwind CSS v4 multi-theme Admin UI (persisted in DB) with TipTap v3 rich text editor.
  - Security: auth sliding-window rate limiting and CSRF Origin/Referer/Fetch-Metadata checks.
  - Editorial & Productivity: Soft Delete (Trash) & Restore, Revisions / Version History with diff preview & rollback, Document Duplicate, Bulk Publish/Unpublish, Import/Export JSON & CSV, Drag-and-Drop reorder (menus, `blocks`, `array`), Quick-Create Relation modal, Command Palette (`⌘K`), Custom Field Registry.
  - Global & Dynamic Systems: Multi-Language Localization (`i18n` with fallback), Scheduled Publishing (`scheduledPublishAt`), Dynamic Webhooks Manager (HMAC-SHA256 signed), Audit Log (`/admin/activity`), Dynamic Roles & Permission Matrix (`/admin/roles`), Dynamic Menu Manager (`/admin/menus` for Admin Sidebar & Frontend Navigation).
  - Upgraded Dashboard (published/draft counts, storage usage, due scheduled queue, recent activity) and redesigned Media Library (collapsible upload panel, dot-grid previews, type filters, bulk delete, Inspector Drawer).
- **CLI (`@rvcms/cli`)**: `init`, `schema:check`, `generate:types`, `db:sync`, and `seed`.
- **Packaging, CI & Docs**: Standardized npm metadata (`0.1.0`, `MIT`, `publishConfig`, per-package `README.md` & `LICENSE`), `.github/workflows/ci.yml`, `.github/workflows/release.yml` (npm `--provenance`), multi-stage `Dockerfile` (Next.js standalone), `docker-compose.yml` (Postgres + MinIO + Mailpit + Web), static Astro docs site (`apps/docs`), `README.md`, 6 guides in `docs/`, `LICENSE` (MIT), `CONTRIBUTING.md`, and `SECURITY.md`.
