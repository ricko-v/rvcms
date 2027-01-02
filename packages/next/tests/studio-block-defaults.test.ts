import type { BlockDefinition } from '@rvcms/core';
import { describe, expect, it } from 'vitest';
import {
  buildDefaultBlockData,
  summarizeBlockTitle,
} from '../src/admin/lib/studio-block-defaults.js';

describe('studio-block-defaults', () => {
  it('generates localized non-empty starter data for standard blocks', () => {
    const heroDef: BlockDefinition = { type: 'hero', label: 'Hero', fields: [] };
    const idHero = buildDefaultBlockData(heroDef, 'id');
    expect(idHero.blockType).toBe('hero');
    expect(String(idHero.headline).length).toBeGreaterThan(5);
    expect(idHero.ctaUrl).toBe('/#kontak');

    const enHero = buildDefaultBlockData(heroDef, 'en');
    expect(enHero.ctaUrl).toBe('/#contact');

    const faqDef: BlockDefinition = { type: 'faq', label: 'FAQ', fields: [] };
    const idFaq = buildDefaultBlockData(faqDef, 'id');
    expect(Array.isArray(idFaq.items)).toBe(true);
    expect((idFaq.items as unknown[]).length).toBeGreaterThanOrEqual(2);

    const pricingDef: BlockDefinition = {
      type: 'pricing',
      label: 'Pricing',
      fields: [],
    };
    const enPricing = buildDefaultBlockData(pricingDef, 'en');
    expect((enPricing.plans as unknown[]).length).toBe(3);
  });

  it('fills required fields for custom block types and summarizes titles cleanly', () => {
    const customDef: BlockDefinition = {
      type: 'callout',
      label: 'Callout',
      fields: [
        { name: 'headline', type: 'text', label: 'Headline', required: true },
        { name: 'enabled', type: 'boolean', required: true },
      ],
    };
    const data = buildDefaultBlockData(customDef, 'en');
    expect(data).toEqual({
      blockType: 'callout',
      headline: 'Headline',
      enabled: false,
    });
    expect(summarizeBlockTitle(data, customDef)).toBe('Headline');
    expect(summarizeBlockTitle({ blockType: 'callout' }, customDef)).toBe(
      'Callout',
    );
  });
});
