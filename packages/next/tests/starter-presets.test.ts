import type { SchemaCollectionSummary, SchemaGlobalSummary } from '@rvcms/core';
import { describe, expect, it } from 'vitest';
import {
  buildStarterGlobalPayload,
  buildStarterPagePayload,
  buildStarterPostPayload,
  findBlocksField,
  STARTER_PRESETS,
} from '../src/admin/lib/starter-presets.js';

const MOCK_PAGE_COL: SchemaCollectionSummary = {
  slug: 'pages',
  label: 'Page',
  pluralLabel: 'Pages',
  drafts: true,
  timestamps: true,
  softDelete: false,
  versions: false,
  system: false,
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'slug', from: 'title', unique: true },
    { name: 'excerpt', type: 'textarea' },
    { name: 'themeOverride', type: 'select', options: [] },
    {
      name: 'sections',
      type: 'blocks',
      blocks: [
        { type: 'hero', label: 'Hero', fields: [] },
        { type: 'stats', label: 'Stats', fields: [] },
        { type: 'features', label: 'Features', fields: [] },
        { type: 'split', label: 'Split', fields: [] },
        { type: 'pricing', label: 'Pricing', fields: [] },
        { type: 'testimonials', label: 'Testimonials', fields: [] },
        { type: 'faq', label: 'FAQ', fields: [] },
        { type: 'cta', label: 'CTA', fields: [] },
      ],
    },
  ],
};

const MOCK_POST_COL: SchemaCollectionSummary = {
  slug: 'posts',
  label: 'Post',
  pluralLabel: 'Posts',
  drafts: true,
  timestamps: true,
  softDelete: false,
  versions: false,
  system: false,
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'slug', from: 'title', unique: true },
    { name: 'excerpt', type: 'textarea' },
    { name: 'content', type: 'richtext', format: 'tiptap-json' },
  ],
};

const MOCK_GLOBAL: SchemaGlobalSummary = {
  slug: 'site_settings',
  label: 'Site Settings',
  fields: [
    { name: 'siteName', type: 'text' },
    { name: 'tagline', type: 'text' },
    { name: 'homePageSlug', type: 'text' },
    { name: 'headerCtaLabel', type: 'text' },
    { name: 'headerCtaUrl', type: 'text' },
    { name: 'footerText', type: 'text' },
  ],
};

describe('starter-presets (Tahap 2 Zero Blank Screen)', () => {
  it('defines 4 business starter presets with bilingual copy and valid blocks', () => {
    expect(STARTER_PRESETS.map((p) => p.id)).toEqual([
      'company-profile',
      'saas-product',
      'cafe-fnb',
      'portfolio-agency',
    ]);
    expect(findBlocksField(MOCK_PAGE_COL)?.name).toBe('sections');

    for (const preset of STARTER_PRESETS) {
      for (const locale of ['id', 'en'] as const) {
        const page = buildStarterPagePayload({
          preset,
          businessName: 'Kopi Maju',
          tagline: 'Segar setiap hari',
          contentLocale: locale,
          pageCollection: MOCK_PAGE_COL,
        });
        expect(page.slug).toBe('home');
        expect(page.status).toBe('published');
        expect(String(page.title)).toContain('Kopi Maju');
        expect(page.themeOverride).toBe(preset.recommendedThemeId);
        const sections = page.sections as Array<{ blockType: string }>;
        expect(sections.length).toBeGreaterThanOrEqual(5);
        expect(sections[0]?.blockType).toBe('hero');

        const post = buildStarterPostPayload({
          preset,
          businessName: 'Kopi Maju',
          contentLocale: locale,
          postCollection: MOCK_POST_COL,
          slugSuffix: 'abc12',
        });
        expect(String(post.slug)).toMatch(/-abc12$/);
        expect((post.content as { type: string }).type).toBe('doc');
        expect(post.status).toBe('published');

        const global = buildStarterGlobalPayload({
          preset,
          businessName: 'Kopi Maju',
          tagline: 'Segar setiap hari',
          contentLocale: locale,
          globalConfig: MOCK_GLOBAL,
        });
        expect(global.siteName).toBe('Kopi Maju');
        expect(global.tagline).toBe('Segar setiap hari');
        expect(global.homePageSlug).toBe('home');
      }
    }
  });

  it('filters unsupported block types and omits status when drafts is false', () => {
    const minimalCol: SchemaCollectionSummary = {
      slug: 'pages',
      label: 'Page',
      pluralLabel: 'Pages',
      drafts: false,
      timestamps: true,
      softDelete: false,
      versions: false,
      system: false,
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'slug', type: 'slug', from: 'title', unique: true },
        {
          name: 'layout',
          type: 'blocks',
          blocks: [
            { type: 'hero', label: 'Hero', fields: [] },
            { type: 'cta', label: 'CTA', fields: [] },
          ],
        },
      ],
    };

    const page = buildStarterPagePayload({
      preset: STARTER_PRESETS[1]!,
      businessName: 'Acme App',
      contentLocale: 'en',
      pageCollection: minimalCol,
      slug: 'home-acme',
    });
    expect(page.status).toBeUndefined();
    expect(page.excerpt).toBeUndefined();
    expect(page.themeOverride).toBeUndefined();
    expect(page.sections).toBeUndefined();
    const layout = page.layout as Array<{ blockType: string }>;
    expect(layout.map((b) => b.blockType)).toEqual(['hero', 'cta']);
  });

  it('only emits declared fields in global and post builders', () => {
    const narrowGlobal: SchemaGlobalSummary = {
      slug: 'site_settings',
      label: 'Site Settings',
      fields: [{ name: 'siteName', type: 'text' }],
    };
    const global = buildStarterGlobalPayload({
      preset: STARTER_PRESETS[0]!,
      businessName: 'Solo Biz',
      contentLocale: 'id',
      globalConfig: narrowGlobal,
    });
    expect(global).toEqual({ siteName: 'Solo Biz' });
  });
});
