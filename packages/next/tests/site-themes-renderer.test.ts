import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_SITE_THEMES,
  MemoryDatabaseAdapter,
  createRVCMS,
  defineTheme,
  resolveSiteTheme,
} from '@rvcms/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppUrl,
  RVCMSBlockRenderer,
  RVCMSThemeShell,
  getThemeHtmlProps,
  resolveClientSiteTheme,
  resolveSiteNavLinks,
  resolveSiteThemeForRequest,
  safeThemeHref,
  safeThemeMediaUrl,
  sanitizeBlockStyle,
  sanitizeGaMeasurementId,
  sanitizeMetaPixelId,
  sanitizeSocialLinks,
  sanitizeWhatsAppNumber,
} from '../src/themes/index.js';
import { shouldAutoCompressImage } from '../src/admin/lib/auto-optimize-image.js';
import { isVisualEditingMessage } from '../src/visual-editing/protocol.js';

describe('@rvcms/next/themes', () => {
  it('enforces admin/editor-only ?rvcms_theme= preview in resolveSiteThemeForRequest()', async () => {
    const cms = await createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    const admin = await cms.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'Password123!',
      name: 'Admin',
    });
    await cms.auth.createUser({
      email: 'viewer@rvcms.dev',
      password: 'Password123!',
      name: 'Viewer',
      role: 'viewer',
    });
    const viewerSession = await cms.auth.login({
      email: 'viewer@rvcms.dev',
      password: 'Password123!',
    });

    // Anonymous caller cannot preview
    const anon = await resolveSiteThemeForRequest(cms, {
      searchParams: { rvcms_theme: 'saas-obsidian' },
    });
    expect(anon.id).toBe('editorial-paper');
    expect(anon.isPreview).toBe(false);

    // Viewer caller cannot preview
    const viewer = await resolveSiteThemeForRequest(cms, {
      searchParams: { rvcms_theme: 'saas-obsidian' },
      cookieHeader: `rvcms_session=${viewerSession.sessionToken}`,
    });
    expect(viewer.id).toBe('editorial-paper');
    expect(viewer.isPreview).toBe(false);

    // Admin caller gets requested preview theme
    const adminPreview = await resolveSiteThemeForRequest(cms, {
      searchParams: { rvcms_theme: 'saas-obsidian' },
      cookieHeader: `rvcms_session=${admin.sessionToken}`,
    });
    expect(adminPreview.id).toBe('saas-obsidian');
    expect(adminPreview.isPreview).toBe(true);
  });

  it('produces valid data attributes and CSS vars for all 5 built-in themes', () => {
    for (const def of DEFAULT_SITE_THEMES) {
      const resolved = resolveSiteTheme(def);
      const props = getThemeHtmlProps(resolved);
      expect(props['data-rvcms-theme']).toBe(def.id);
      expect(props['data-rv-hero']).toBe(def.layout.heroStyle);
      const styleMap = props.style as Record<string, string>;
      expect(styleMap['--rv-accent']).toBe(def.tokens.accent);
      expect(styleMap['--rv-canvas']).toBe(def.tokens.canvas);
      expect(styleMap['--rv-light-canvas']).toMatch(/^#/);
      expect(styleMap['--rv-dark-canvas']).toMatch(/^#/);
      expect(styleMap['--rv-light-canvas']).not.toBe(styleMap['--rv-dark-canvas']);
    }

    const shellWithToggle = renderToStaticMarkup(
      createElement(RVCMSThemeShell, {
        theme: resolveSiteTheme(DEFAULT_SITE_THEMES[0]!),
        siteName: 'Demo',
        enableVisualEditing: false,
        children: createElement('div', null, 'Body'),
      }),
    );
    expect(shellWithToggle).toContain('rv-scheme-toggle');

    const shellNoToggle = renderToStaticMarkup(
      createElement(RVCMSThemeShell, {
        theme: resolveSiteTheme(DEFAULT_SITE_THEMES[0]!),
        siteName: 'Demo',
        showColorModeToggle: false,
        enableVisualEditing: false,
        children: createElement('div', null, 'Body'),
      }),
    );
    expect(shellNoToggle).not.toContain('rv-scheme-toggle');

    const shellWithNav = renderToStaticMarkup(
      createElement(RVCMSThemeShell, {
        theme: resolveSiteTheme(DEFAULT_SITE_THEMES[0]!),
        siteName: 'Demo',
        navLinks: [
          { label: 'Beranda', href: '/' },
          { label: 'Artikel', href: '/posts' },
          { label: 'Docs', href: 'https://example.com', openInNewTab: true },
        ],
        enableVisualEditing: false,
        children: createElement('div', null, 'Body'),
      }),
    );
    expect(shellWithNav).toContain('href="/posts"');
    expect(shellWithNav).toContain('target="_blank"');
    expect(shellWithNav).toContain('rel="noopener noreferrer"');

    const writerDef = defineTheme({
      id: 'custom-writer',
      name: 'Custom Writer',
      description: 'Custom reading theme.',
      category: 'blog',
      tokens: {
        canvas: '#fffefb',
        surface: '#faf8f4',
        surfaceAlt: '#f3efe7',
        ink: '#1f1d1a',
        muted: '#57524b',
        subtle: '#80796f',
        border: '#e8e3d9',
        accent: '#3f6212',
        accentInk: '#ffffff',
        radius: 8,
        maxWidth: 820,
      },
      layout: {
        colorMode: 'auto',
        fontPairing: 'classic',
        headerStyle: 'minimal',
        heroStyle: 'minimal-prose',
        cardStyle: 'minimal',
        footerStyle: 'centered',
        sectionLayout: 'single-column',
      },
      settings: [
        {
          key: 'readingWidth',
          label: 'Reading Column Width',
          type: 'select',
          defaultValue: 'comfortable',
          options: [
            { label: 'Narrow (640px)', value: 'narrow' },
            { label: 'Comfortable (760px)', value: 'comfortable' },
            { label: 'Wide (920px)', value: 'wide' },
          ],
        },
      ],
    });
    const narrow = resolveSiteTheme(writerDef, {
      customSettings: { readingWidth: 'narrow' },
    });
    expect((getThemeHtmlProps(narrow).style as Record<string, string>)['--rv-max-width']).toBe('640px');

    const themesCss = readFileSync(
      resolve(process.cwd(), 'src/themes/themes.css'),
      'utf8',
    );
    expect(themesCss).toContain(':where(.rv-theme-root) a');
    expect(themesCss).toContain('.rv-theme-root .rv-btn');
    expect(themesCss).toContain('.rv-theme-root[data-rv-card] .rv-card-item.rv-pricing-featured');
    expect(themesCss).toContain('[data-rv-user-scheme="dark"]');
    expect(themesCss).toContain('[data-rv-user-scheme="light"]');
    expect(themesCss).toContain('.rv-scheme-toggle');
    expect(themesCss).toContain('.rv-whatsapp-fab');
    expect(themesCss).toContain('.rv-footer-socials');
  });

  it('sanitizes WhatsApp, social links, analytics IDs, and auto-compress predicates', () => {
    expect(sanitizeWhatsAppNumber('0812-3456-7890')).toBe('6281234567890');
    expect(sanitizeWhatsAppNumber('+62 812 345 6789')).toBe('628123456789');
    expect(sanitizeWhatsAppNumber('abc')).toBeNull();
    expect(buildWhatsAppUrl('081234567890', 'Halo Kak!')).toBe(
      'https://wa.me/6281234567890?text=Halo%20Kak!',
    );

    const socials = sanitizeSocialLinks({
      instagram: '@mybrand',
      tiktok: '@mybrand',
      linkedin: 'javascript:alert(1)',
      youtube: 'https://youtube.com/@mybrand',
      email: 'hello@mybrand.com',
    });
    expect(socials).toEqual([
      { kind: 'instagram', label: 'Instagram', href: 'https://instagram.com/mybrand' },
      { kind: 'tiktok', label: 'TikTok', href: 'https://tiktok.com/@mybrand' },
      { kind: 'youtube', label: 'YouTube', href: 'https://youtube.com/@mybrand' },
      { kind: 'email', label: 'Email', href: 'mailto:hello@mybrand.com' },
    ]);

    expect(sanitizeGaMeasurementId('g-abc12345')).toBe('G-ABC12345');
    expect(sanitizeGaMeasurementId("G-1234');alert(1)//")).toBeNull();
    expect(sanitizeMetaPixelId('123456789012345')).toBe('123456789012345');
    expect(sanitizeMetaPixelId('1234<script>')).toBeNull();

    const shellHtml = renderToStaticMarkup(
      createElement(RVCMSThemeShell, {
        theme: resolveSiteTheme(DEFAULT_SITE_THEMES[0]!),
        siteName: 'Demo',
        whatsappNumber: '081234567890',
        whatsappMessage: 'Hi!',
        socialLinks: { instagram: '@demo', email: 'hi@demo.com' },
        enableVisualEditing: false,
        children: createElement('div', null, 'Body'),
      }),
    );
    expect(shellHtml).toContain('rv-whatsapp-fab');
    expect(shellHtml).toContain('https://wa.me/6281234567890?text=Hi!');
    expect(shellHtml).toContain('rv-footer-socials');
    expect(shellHtml).toContain('https://instagram.com/demo');
    expect(shellHtml).toContain('mailto:hi@demo.com');

    expect(shouldAutoCompressImage({ type: 'image/jpeg', size: 2_000_000 })).toBe(true);
    expect(shouldAutoCompressImage({ type: 'image/png', size: 1_800_000 })).toBe(true);
    expect(shouldAutoCompressImage({ type: 'image/webp', size: 500_000 })).toBe(false);
    expect(shouldAutoCompressImage({ type: 'image/svg+xml', size: 2_000_000 })).toBe(false);
    expect(shouldAutoCompressImage({ type: 'application/pdf', size: 5_000_000 })).toBe(false);
  });

  it('renders all 12 standard blocks, sanitizes unsafe URLs, and supports Level-2 overrides', () => {
    expect(safeThemeHref('javascript:alert(1)')).toBe('#');
    expect(safeThemeHref('/\\evil.com')).toBe('#');
    expect(safeThemeHref('https://example.com')).toBe('https://example.com');
    expect(safeThemeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(safeThemeMediaUrl('/api/cms/media/file/abc.png')).toBe('/api/cms/media/file/abc.png');

    const theme = resolveSiteTheme(DEFAULT_SITE_THEMES[0]!);
    const blocks = [
      { blockType: 'hero', badge: 'New', headline: 'Hello World', ctaLabel: 'Go', ctaUrl: 'javascript:alert(1)' },
      { blockType: 'features', heading: 'Features', items: [{ title: 'Fast', description: 'Very fast' }] },
      { blockType: 'stats', heading: 'Stats', items: [{ value: '99%', label: 'Uptime' }] },
      { blockType: 'split', heading: 'Split', body: 'Body', imageUrl: '/img.png', imagePosition: 'left' },
      { blockType: 'testimonials', heading: 'Love', items: [{ quote: 'Great!', author: 'Alice' }] },
      { blockType: 'richtext', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Rich prose' }] }] } },
      { blockType: 'pricing', heading: 'Pricing', plans: [{ name: 'Pro', price: '$19', features: 'A\nB', ctaUrl: '/buy' }] },
      { blockType: 'posts', heading: 'Posts', limit: 2 },
      { blockType: 'gallery', heading: 'Gallery', columns: '3', items: [{ imageUrl: '/g1.png', caption: 'Cap 1' }] },
      { blockType: 'faq', heading: 'FAQ', items: [{ question: 'Why?', answer: 'Because.' }] },
      { blockType: 'form', heading: 'Contact', formSlug: 'contact' },
      { blockType: 'cta', heading: 'Ship now', description: 'Do it.', buttonLabel: 'Start', buttonUrl: '/admin' },
    ];
    const posts = [{ id: 'p1', slug: 'hello-post', title: 'Hello Post', excerpt: 'Excerpt' }];

    const html = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, { blocks, theme, posts }),
    );
    for (const block of blocks) {
      expect(html).toContain(`data-rvcms-block-type="${block.blockType}"`);
    }
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('aria-labelledby="faq-heading-9"');
    expect(html).toContain('Hello Post');
    expect(html).toContain('Rich prose');

    // Level-2 component override
    const overridden = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        blocks: [{ blockType: 'hero', headline: 'Custom Hero Title' }],
        theme,
        components: {
          hero: ({ block }) =>
            createElement('section', { className: 'custom-hero' }, String(block.headline)),
        },
      }),
    );
    expect(overridden).toContain('class="custom-hero"');
    expect(overridden).toContain('Custom Hero Title');
  });

  it('renders RVCMSThemeShell with announcement bar and preview banner', () => {
    const commerce = DEFAULT_SITE_THEMES.find((t) => t.id === 'boutique-commerce')!;
    const theme = resolveSiteTheme(
      commerce,
      { customSettings: { announcementBar: 'Free shipping today' } },
      true,
    );
    const html = renderToStaticMarkup(
      createElement(
        RVCMSThemeShell,
        {
          theme,
          siteName: 'Good Thread',
          headerCtaLabel: 'Shop',
          headerCtaUrl: '/shop',
          enableVisualEditing: false,
          children: createElement('p', null, 'Store content'),
        },
      ),
    );
    expect(html).toContain('data-rvcms-theme="boutique-commerce"');
    expect(html).toContain('Free shipping today');
    expect(html).toContain('Good Thread');
    expect(html).toContain('Store content');
    expect(html).toContain('Previewing:');
  });

  it('emits data-rv-section-layout and distinct structural markup per theme', () => {
    const swiss = resolveSiteTheme(
      DEFAULT_SITE_THEMES.find((t) => t.id === 'swiss-studio')!,
    );
    expect(getThemeHtmlProps(swiss)['data-rv-section-layout']).toBe('swiss-grid');
    const swissHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        theme: swiss,
        blocks: [
          { blockType: 'hero', headline: 'Swiss Poster' },
          { blockType: 'cta', heading: 'Act now', buttonLabel: 'Go', buttonUrl: '/admin' },
        ],
      }),
    );
    expect(swissHtml).toContain('rv-hero-poster');
    expect(swissHtml).toContain('rv-cta-split');

    const commerce = resolveSiteTheme(
      DEFAULT_SITE_THEMES.find((t) => t.id === 'boutique-commerce')!,
    );
    const commerceHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        theme: commerce,
        blocks: [{ blockType: 'hero', headline: 'Shop Collection' }],
      }),
    );
    expect(commerceHtml).toContain('rv-hero-split');

    const corp = resolveSiteTheme(
      DEFAULT_SITE_THEMES.find((t) => t.id === 'clean-corporate')!,
    );
    const corpHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        theme: corp,
        blocks: [
          { blockType: 'hero', headline: 'Enterprise Ready' },
          { blockType: 'faq', heading: 'FAQ', items: [{ question: 'SLA?', answer: '99.99%' }] },
        ],
      }),
    );
    expect(corpHtml).toContain('rv-hero-corporate');
    expect(corpHtml).toContain('rv-faq-split');
  });

  it('respects pageThemeOverride while allowing admin ?rvcms_theme= preview to win', async () => {
    const cms = await createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    const admin = await cms.auth.setupFirstAdmin({
      email: 'override-admin@rvcms.dev',
      password: 'Password123!',
      name: 'Admin',
    });

    const pageTheme = await resolveSiteThemeForRequest(cms, {
      pageThemeOverride: 'swiss-studio',
    });
    expect(pageTheme.id).toBe('swiss-studio');
    expect(pageTheme.isPreview).toBe(false);

    const adminPreviewWins = await resolveSiteThemeForRequest(cms, {
      pageThemeOverride: 'swiss-studio',
      searchParams: { rvcms_theme: 'saas-obsidian' },
      cookieHeader: `rvcms_session=${admin.sessionToken}`,
    });
    expect(adminPreviewWins.id).toBe('saas-obsidian');
    expect(adminPreviewWins.isPreview).toBe(true);
  });

  it('safely renders optional images on hero, features, testimonials, and cta blocks', () => {
    const editorial = resolveSiteTheme(
      DEFAULT_SITE_THEMES.find((t) => t.id === 'editorial-paper')!,
    );
    const commerce = resolveSiteTheme(
      DEFAULT_SITE_THEMES.find((t) => t.id === 'boutique-commerce')!,
    );

    const blocks = [
      {
        blockType: 'hero',
        headline: 'Visual Hero',
        imageUrl: '/api/cms/media/file/hero.jpg',
        imageAlt: 'Hero showcase',
      },
      {
        blockType: 'features',
        heading: 'Feature Visuals',
        items: [
          {
            title: 'Fast Editing',
            description: 'Instant previews',
            imageUrl: 'https://cdn.example.com/feature.png',
            imageAlt: 'Feature card visual',
          },
        ],
      },
      {
        blockType: 'testimonials',
        heading: 'Voices',
        items: [
          {
            quote: 'Amazing workflow!',
            author: 'Budi Santoso',
            role: 'CTO',
            avatarUrl: '/api/cms/media/file/budi.jpg',
          },
        ],
      },
      {
        blockType: 'cta',
        heading: 'Start Today',
        description: 'Launch faster.',
        backgroundImageUrl: '/api/cms/media/file/cta-bg.jpg',
        buttonLabel: 'Go',
        buttonUrl: '/admin',
      },
    ];

    const editorialHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, { theme: editorial, blocks }),
    );
    expect(editorialHtml).toContain('rv-hero-media');
    expect(editorialHtml).toContain('src="/api/cms/media/file/hero.jpg"');
    expect(editorialHtml).toContain('alt="Hero showcase"');
    expect(editorialHtml).toContain('rv-feature-media');
    expect(editorialHtml).toContain('src="https://cdn.example.com/feature.png"');
    expect(editorialHtml).toContain('rv-avatar-img');
    expect(editorialHtml).toContain('src="/api/cms/media/file/budi.jpg"');
    expect(editorialHtml).toContain('rv-cta-has-bg');
    expect(editorialHtml).toContain('rv-cta-bg-img');
    expect(editorialHtml).toContain('rv-cta-bg-scrim');
    expect(editorialHtml).toContain('src="/api/cms/media/file/cta-bg.jpg"');

    const commerceHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        theme: commerce,
        blocks: [blocks[0]!],
      }),
    );
    expect(commerceHtml).toContain('rv-split-img');
    expect(commerceHtml).toContain('src="/api/cms/media/file/hero.jpg"');
    expect(commerceHtml).not.toContain('rv-split-placeholder');

    // Ensure unsafe URLs are stripped across all 4 blocks
    const unsafeBlocks = [
      { blockType: 'hero', headline: 'Bad Hero', imageUrl: 'javascript:alert(1)' },
      {
        blockType: 'features',
        items: [{ title: 'Bad Feature', imageUrl: 'javascript:alert(1)' }],
      },
      {
        blockType: 'testimonials',
        items: [{ quote: 'Bad', author: 'Eve', avatarUrl: 'javascript:alert(1)' }],
      },
      {
        blockType: 'cta',
        heading: 'Bad CTA',
        backgroundImageUrl: 'javascript:alert(1)',
      },
    ];
    const unsafeHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, { theme: editorial, blocks: unsafeBlocks }),
    );
    expect(unsafeHtml).not.toContain('javascript:alert(1)');
    expect(unsafeHtml).not.toContain('rv-hero-media');
    expect(unsafeHtml).not.toContain('rv-feature-media');
    expect(unsafeHtml).not.toContain('rv-avatar-img');
    expect(unsafeHtml).not.toContain('rv-cta-has-bg');
    expect(unsafeHtml).toContain('class="rv-avatar">E</span>');
  });

  it('emits colorScheme and --rv-dark-* CSS vars when colorMode is overridden', () => {
    const swiss = DEFAULT_SITE_THEMES.find((t) => t.id === 'swiss-studio')!;
    const darkSwiss = resolveSiteTheme(swiss, {
      colorMode: 'dark',
      canvas: '#FFFBF2',
      surface: '#FEF3C7',
    });
    const darkProps = getThemeHtmlProps(darkSwiss);
    const darkStyle = darkProps.style as Record<string, string>;
    expect(darkProps['data-rv-color-mode']).toBe('dark');
    expect(darkStyle.colorScheme).toBe('dark');
    expect(darkStyle['--rv-canvas']).toBe('#0c0c0e');
    expect(darkStyle['--rv-ink']).toBe('#f5f5f5');

    const autoSwiss = resolveSiteTheme(swiss, { colorMode: 'auto' });
    const autoProps = getThemeHtmlProps(autoSwiss);
    const autoStyle = autoProps.style as Record<string, string>;
    expect(autoProps['data-rv-color-mode']).toBe('auto');
    expect(autoStyle.colorScheme).toBe('light dark');
    expect(autoStyle['--rv-dark-canvas']).toBe('#0c0c0e');
    expect(autoStyle['--rv-dark-ink']).toBe('#f5f5f5');
  });

  it('gates rvcms_theme_draft to admin/editor and validates rvcms:theme-preview messages', async () => {
    const cms = await createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    const admin = await cms.auth.setupFirstAdmin({
      email: 'draft-admin@rvcms.dev',
      password: 'Password123!',
      name: 'Admin',
    });
    await cms.auth.createUser({
      email: 'draft-viewer@rvcms.dev',
      password: 'Password123!',
      name: 'Viewer',
      role: 'viewer',
    });
    const viewerSession = await cms.auth.login({
      email: 'draft-viewer@rvcms.dev',
      password: 'Password123!',
    });

    const draftJson = JSON.stringify({
      accent: '#C2185B',
      headerStyle: 'floating',
      sectionLayout: 'bento',
      colorMode: 'dark',
    });

    // Admin gets unsaved draft customization without mutating DB
    const adminDraft = await resolveSiteThemeForRequest(cms, {
      searchParams: {
        rvcms_theme: 'swiss-studio',
        rvcms_theme_draft: draftJson,
      },
      cookieHeader: `rvcms_session=${admin.sessionToken}`,
    });
    expect(adminDraft.id).toBe('swiss-studio');
    expect(adminDraft.isPreview).toBe(true);
    expect(adminDraft.tokens.accent).toBe('#C2185B');
    expect(adminDraft.layout.headerStyle).toBe('floating');
    expect(adminDraft.layout.sectionLayout).toBe('bento');
    expect(adminDraft.layout.colorMode).toBe('dark');

    // DB remains untouched
    const persisted = await cms.getSiteThemeState();
    expect(persisted.activeThemeId).toBe('editorial-paper');
    expect(persisted.customizationsByTheme).toEqual({});

    // Anonymous and viewer cannot apply draft
    const anonDraft = await resolveSiteThemeForRequest(cms, {
      searchParams: {
        rvcms_theme: 'swiss-studio',
        rvcms_theme_draft: draftJson,
      },
    });
    expect(anonDraft.id).toBe('editorial-paper');
    expect(anonDraft.isPreview).toBe(false);

    const viewerDraft = await resolveSiteThemeForRequest(cms, {
      searchParams: {
        rvcms_theme: 'swiss-studio',
        rvcms_theme_draft: draftJson,
      },
      cookieHeader: `rvcms_session=${viewerSession.sessionToken}`,
    });
    expect(viewerDraft.id).toBe('editorial-paper');
    expect(viewerDraft.isPreview).toBe(false);

    // Oversized & malformed drafts are ignored safely
    const oversized = await resolveSiteThemeForRequest(cms, {
      searchParams: {
        rvcms_theme: 'swiss-studio',
        rvcms_theme_draft: 'x'.repeat(5000),
      },
      cookieHeader: `rvcms_session=${admin.sessionToken}`,
    });
    expect(oversized.id).toBe('swiss-studio');
    expect(oversized.tokens.accent).toBe('#e11d48');

    const malformed = await resolveSiteThemeForRequest(cms, {
      searchParams: {
        rvcms_theme: 'swiss-studio',
        rvcms_theme_draft: '{not-json',
      },
      cookieHeader: `rvcms_session=${admin.sessionToken}`,
    });
    expect(malformed.id).toBe('swiss-studio');
    expect(malformed.tokens.accent).toBe('#e11d48');

    // postMessage protocol validator
    expect(isVisualEditingMessage({ type: 'rvcms:theme-preview-ready' })).toBe(true);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:theme-preview',
        payload: {
          themeId: 'swiss-studio',
          colorMode: 'dark',
          colorScheme: 'dark',
          fontPairing: 'modern',
          headerStyle: 'sticky',
          heroStyle: 'clean-centered',
          cardStyle: 'bordered',
          sectionLayout: 'bento',
          cssVars: {
            '--rv-canvas': '#0c0c0e',
            '--rv-accent': '#C2185B',
            '--rv-radius': '20px',
            '--rv-max-width': '1200px',
          },
        },
      }),
    ).toBe(true);

    // Reject disallowed var name & unsafe CSS values
    expect(
      isVisualEditingMessage({
        type: 'rvcms:theme-preview',
        payload: {
          themeId: 'swiss-studio',
          colorMode: 'dark',
          colorScheme: 'dark',
          fontPairing: 'modern',
          headerStyle: 'sticky',
          heroStyle: 'clean-centered',
          cardStyle: 'bordered',
          sectionLayout: 'bento',
          cssVars: { '--evil': '#000' },
        },
      }),
    ).toBe(false);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:theme-preview',
        payload: {
          themeId: 'swiss-studio',
          colorMode: 'dark',
          colorScheme: 'dark',
          fontPairing: 'modern',
          headerStyle: 'sticky',
          heroStyle: 'clean-centered',
          cardStyle: 'bordered',
          sectionLayout: 'bento',
          cssVars: { '--rv-canvas': 'url(javascript:alert(1))' },
        },
      }),
    ).toBe(false);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:theme-preview',
        payload: {
          themeId: 'swiss-studio',
          colorMode: 'dark',
          colorScheme: 'dark',
          fontPairing: 'modern',
          headerStyle: 'sticky',
          heroStyle: 'clean-centered',
          cardStyle: 'bordered',
          sectionLayout: 'bento',
          cssVars: { '--rv-canvas': '#fff; background:red' },
        },
      }),
    ).toBe(false);
  });

  it('resolves frontend menus into sanitized navLinks via resolveSiteNavLinks()', async () => {
    const cms = await createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    const admin = await cms.auth.setupFirstAdmin({
      email: 'nav-admin@rvcms.dev',
      password: 'Password123!',
      name: 'Admin',
    });
    const req = { user: admin.user, overrideAccess: true };
    await cms.create(
      'menus',
      {
        name: 'Main Navbar',
        slug: 'main-navbar',
        location: 'frontend',
        active: true,
        items: [
          { id: 'home', label: 'Beranda', type: 'custom', target: '/', order: 0 },
          { id: 'posts', label: 'Artikel', type: 'collection', target: 'posts', order: 1 },
          {
            id: 'grp',
            label: 'Lainnya',
            type: 'group',
            order: 2,
            children: [
              { id: 'about', label: 'Tentang', type: 'custom', target: '/about', order: 0 },
              {
                id: 'ext',
                label: 'Docs',
                type: 'custom',
                target: 'https://example.com',
                openInNewTab: true,
                order: 1,
              },
              {
                id: 'bad',
                label: 'Bad',
                type: 'custom',
                target: 'javascript:alert(1)',
                order: 2,
              },
            ],
          },
        ],
      },
      { req },
    );

    const links = await resolveSiteNavLinks(cms);
    expect(links).toEqual([
      { label: 'Beranda', href: '/' },
      { label: 'Artikel', href: '/posts' },
      { label: 'Tentang', href: '/about' },
      { label: 'Docs', href: 'https://example.com', openInNewTab: true },
      { label: 'Bad', href: '#' },
    ]);
  });

  it('sanitizes per-section _style, hides hidden blocks unless previewing, and resolves client themes purely', () => {
    expect(
      sanitizeBlockStyle({
        bgColor: '#111827',
        textColor: '#f8fafc',
        accentColor: '#38bdf8',
        paddingY: 'spacious',
        align: 'center',
        hidden: true,
      }),
    ).toEqual({
      bgColor: '#111827',
      textColor: '#f8fafc',
      accentColor: '#38bdf8',
      paddingY: 'spacious',
      align: 'center',
      hidden: true,
    });

    expect(
      sanitizeBlockStyle({
        bgColor: 'red; url(evil)',
        paddingY: 'gigantic',
        align: 'justify',
        hidden: false,
      }),
    ).toBeNull();

    const theme = resolveClientSiteTheme(DEFAULT_SITE_THEMES[0]!, {
      colorMode: 'dark',
      accent: '#fde047',
    });
    expect(theme.layout.colorMode).toBe('dark');
    expect(theme.tokens.accent).toBe('#fde047');
    expect(theme.tokens.accentInk).toBe('#0b1220');

    const blocks = [
      {
        blockType: 'cta',
        heading: 'Styled CTA',
        buttonLabel: 'Go',
        buttonUrl: '/#go',
        _style: {
          bgColor: '#0f172a',
          textColor: '#f8fafc',
          accentColor: '#38bdf8',
          paddingY: 'spacious',
          align: 'center',
        },
      },
      {
        blockType: 'faq',
        heading: 'Hidden FAQ',
        items: [{ question: 'Q?', answer: 'A!' }],
        _style: { hidden: true },
      },
    ];

    const pubHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, { blocks, theme }),
    );
    expect(pubHtml).toContain('--rv-block-bg:#0f172a');
    expect(pubHtml).toContain('--rv-block-ink:#f8fafc');
    expect(pubHtml).toContain('--rv-block-accent:#38bdf8');
    expect(pubHtml).toContain('data-rv-block-pad="spacious"');
    expect(pubHtml).toContain('data-rv-block-align="center"');
    expect(pubHtml).not.toContain('Hidden FAQ');

    const studioHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        blocks,
        theme,
        showHiddenBlocks: true,
      }),
    );
    expect(studioHtml).toContain('Hidden FAQ');
    expect(studioHtml).toContain('data-rv-block-hidden="true"');

    // Public render has zero contenteditable markup
    expect(pubHtml).not.toContain('contenteditable');
    expect(pubHtml).not.toContain('rv-studio-img-pill');

    // Inline editing render enables plain-text editing & photo picker pill
    const inlineHtml = renderToStaticMarkup(
      createElement(RVCMSBlockRenderer, {
        blocks: [
          {
            blockType: 'hero',
            badge: 'Live',
            headline: 'Edit Me',
            subtitle: 'Sub copy',
            ctaLabel: 'Go',
            ctaUrl: '/#go',
          },
          {
            blockType: 'split',
            heading: 'Split Visual',
            body: 'Body text',
          },
        ],
        theme,
        inlineEdit: {
          onChangeField: () => {},
          onChangeArrayItemField: () => {},
          onPickImage: () => {},
          changePhotoLabel: 'Ganti Foto',
        },
      }),
    );
    expect(inlineHtml).toContain('rv-inline-editable');
    expect(inlineHtml).toContain('contentEditable="true"');
    expect(inlineHtml).toContain('rv-studio-img-pill');
    expect(inlineHtml).toContain('Ganti Foto');
  });
});
