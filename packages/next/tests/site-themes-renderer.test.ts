import {
  DEFAULT_SITE_THEMES,
  MemoryDatabaseAdapter,
  createRVCMS,
  resolveSiteTheme,
} from '@rvcms/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  RVCMSBlockRenderer,
  RVCMSThemeShell,
  getThemeHtmlProps,
  resolveSiteThemeForRequest,
  safeThemeHref,
  safeThemeMediaUrl,
} from '../src/themes/index.js';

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

  it('produces valid data attributes and CSS vars for all 6 built-in themes', () => {
    for (const def of DEFAULT_SITE_THEMES) {
      const resolved = resolveSiteTheme(def);
      const props = getThemeHtmlProps(resolved);
      expect(props['data-rvcms-theme']).toBe(def.id);
      expect(props['data-rv-hero']).toBe(def.layout.heroStyle);
      const styleMap = props.style as Record<string, string>;
      expect(styleMap['--rv-accent']).toBe(def.tokens.accent);
      expect(styleMap['--rv-canvas']).toBe(def.tokens.canvas);
    }

    const writerDef = DEFAULT_SITE_THEMES.find((t) => t.id === 'minimal-writer')!;
    const narrow = resolveSiteTheme(writerDef, {
      customSettings: { readingWidth: 'narrow' },
    });
    expect((getThemeHtmlProps(narrow).style as Record<string, string>)['--rv-max-width']).toBe('640px');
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
});
