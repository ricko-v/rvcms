import type { ResolvedSiteTheme } from '@rvcms/core';
import { rvcmsBlockProps } from '@rvcms/next';
import { safeThemeHref } from '@rvcms/next/themes';
import Link from 'next/link';
import { DynamicFormEmbed } from './dynamic-form-embed';
import { GalleryLightbox, type GalleryItem } from './gallery-lightbox';
import { TipTapRenderer } from './tiptap-renderer';

type BlockRecord = {
  blockType?: string;
  [key: string]: unknown;
};

function safeMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function SectionHeader({
  eyebrow,
  heading,
  headingId,
}: {
  eyebrow: string;
  heading?: string;
  headingId?: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-[var(--site-accent,#0f766e)]">
        <span
          aria-hidden="true"
          className="h-px w-5 bg-[var(--site-accent,#0f766e)]/50"
        />
        <span>{eyebrow}</span>
        <span
          aria-hidden="true"
          className="h-px w-5 bg-[var(--site-accent,#0f766e)]/50"
        />
      </div>
      {heading && (
        <h2
          id={headingId}
          className="rvcms-display mt-3 text-3xl font-normal leading-[1.12] tracking-tight text-[var(--pub-ink)] sm:text-4xl lg:text-[2.65rem]"
        >
          {heading}
        </h2>
      )}
    </div>
  );
}

const BLOCK_ANCHORS: Record<string, string> = {
  hero: 'hero',
  stats: 'stats',
  features: 'features',
  split: 'showcase',
  testimonials: 'testimonials',
  richtext: 'about',
  pricing: 'pricing',
  posts: 'posts',
  gallery: 'gallery',
  faq: 'faq',
  form: 'contact',
  cta: 'cta',
};

const COPY = {
  en: {
    capabilities: 'Capabilities',
    stats: 'By The Numbers',
    testimonials: 'Social Proof',
    pricing: 'Pricing',
    popular: 'Most Popular',
    questions: 'Questions',
    contact: 'Contact',
    editorial: 'Editorial',
    gallery: 'Gallery',
    architecture: 'Architecture Notes',
    ready: 'Ready to ship',
    readArticle: 'Read article →',
    getStarted: 'Get Started',
    choosePlan: 'Choose Plan',
    learnMore: 'Learn More',
    heroMeta: [
      'Modular Block Engine',
      'Live Split Preview',
      '100% Editable in Studio',
    ],
    mediaPlaceholder: 'Add an Image URL in Studio to preview media',
  },
  id: {
    capabilities: 'Keunggulan',
    stats: 'Dalam Angka',
    testimonials: 'Testimoni',
    pricing: 'Harga',
    popular: 'Paling Populer',
    questions: 'Pertanyaan',
    contact: 'Kontak',
    editorial: 'Artikel',
    gallery: 'Galeri',
    architecture: 'Catatan Arsitektur',
    ready: 'Siap Meluncur',
    readArticle: 'Baca artikel →',
    getStarted: 'Mulai Sekarang',
    choosePlan: 'Pilih Paket',
    learnMore: 'Selengkapnya',
    heroMeta: [
      'Engine Blok Modular',
      'Live Split Preview',
      '100% Bisa Diedit di Studio',
    ],
    mediaPlaceholder: 'Tambahkan URL gambar di Studio untuk pratinjau media',
  },
} as const;

function localizeHref(href: string, activeLocale: string): string {
  const safe = safeThemeHref(href);
  if (activeLocale !== 'id') return safe;
  if (!safe.startsWith('/') && !safe.startsWith('#')) return safe;
  if (safe.startsWith('#')) return `/?lang=id${safe}`;
  if (
    safe.startsWith('/admin') ||
    safe.startsWith('/api') ||
    safe === '/sitemap.xml' ||
    safe === '/rss.xml' ||
    safe.startsWith('/robots.txt')
  ) {
    return safe;
  }
  const hashIdx = safe.indexOf('#');
  const hash = hashIdx >= 0 ? safe.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? safe.slice(0, hashIdx) : safe;
  if (beforeHash.includes('lang=')) return safe;
  const sep = beforeHash.includes('?') ? '&' : '?';
  return `${beforeHash || '/'}${sep}lang=id${hash}`;
}

export function BlockRenderer({
  blocks,
  posts = [],
  activeLocale = 'en',
  siteTheme,
}: {
  blocks: BlockRecord[];
  posts?: Array<Record<string, unknown>>;
  activeLocale?: string;
  siteTheme?: ResolvedSiteTheme;
}) {
  const t = activeLocale === 'id' ? COPY.id : COPY.en;
  const heroStyle = siteTheme?.layout.heroStyle ?? 'editorial-grid';
  const sectionLayout = siteTheme?.layout.sectionLayout ?? 'classic-grid';
  const seenCounts = new Map<string, number>();
  const getAnchorId = (blockType?: string): string | undefined => {
    if (!blockType) return undefined;
    const base = BLOCK_ANCHORS[blockType];
    if (!base) return undefined;
    const count = (seenCounts.get(base) ?? 0) + 1;
    seenCounts.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  };

  return (
    <div className="space-y-20 sm:space-y-24">
      {blocks.map((block, idx) => {
        const key = `${block.blockType ?? 'block'}-${idx}`;
        const sectionId = getAnchorId(block.blockType);
        const content = (() => {
          switch (block.blockType) {
          case 'hero': {
            const ctaUrl =
              typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
            const heroImageUrl = safeMediaUrl(block.imageUrl);
            const heroImageAlt =
              typeof block.imageAlt === 'string' && block.imageAlt.trim()
                ? block.imageAlt.trim()
                : String(block.headline ?? 'Hero visual');

            if (heroStyle === 'bold-brutalist') {
              return (
                <section
                  key={key}
                  id={sectionId}
                  className="rvcms-hero-grid scroll-mt-24 grid gap-8 border-2 border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 text-left shadow-[8px_8px_0_var(--pub-border)] lg:grid-cols-12 lg:items-end lg:p-14"
                >
                  <div className="lg:col-span-8">
                    {typeof block.badge === 'string' && block.badge.trim() && (
                      <span className="inline-block bg-[var(--site-accent)] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-white">
                        {block.badge}
                      </span>
                    )}
                    <h1 className="rvcms-display mt-5 text-5xl font-bold uppercase leading-[0.95] tracking-tighter text-[var(--pub-ink)] sm:text-6xl lg:text-7xl">
                      {String(block.headline ?? '')}
                    </h1>
                  </div>
                  <div className="space-y-6 lg:col-span-4 lg:border-l-2 lg:border-[var(--pub-border)] lg:pl-8">
                    {typeof block.subtitle === 'string' && block.subtitle.trim() && (
                      <p className="text-base leading-relaxed text-[var(--pub-muted)]">
                        {block.subtitle}
                      </p>
                    )}
                    {ctaUrl && (
                      <Link
                        href={localizeHref(ctaUrl, activeLocale)}
                        className="inline-flex items-center gap-2 bg-[var(--site-accent)] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white transition hover:opacity-90"
                      >
                        <span>{String(block.ctaLabel || t.getStarted)}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </div>
                  {heroImageUrl && (
                    <div className="overflow-hidden border-2 border-[var(--pub-border)] bg-[var(--pub-surface-alt)] lg:col-span-12">
                      <img
                        src={heroImageUrl}
                        alt={heroImageAlt}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </div>
                  )}
                </section>
              );
            }

            if (heroStyle === 'split-showcase') {
              return (
                <section
                  key={key}
                  id={sectionId}
                  className="scroll-mt-24 grid items-center gap-10 rounded-lg border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 text-left sm:p-12 lg:grid-cols-12"
                >
                  <div className="space-y-5 lg:col-span-7">
                    {typeof block.badge === 'string' && block.badge.trim() && (
                      <span className="inline-block border-b border-[var(--site-accent)] pb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--site-accent)]">
                        {block.badge}
                      </span>
                    )}
                    <h1 className="rvcms-display text-4xl font-normal leading-[1.06] tracking-tight text-[var(--pub-ink)] sm:text-5xl lg:text-6xl">
                      {String(block.headline ?? '')}
                    </h1>
                    {typeof block.subtitle === 'string' && block.subtitle.trim() && (
                      <p className="max-w-xl text-base leading-relaxed text-[var(--pub-muted)]">
                        {block.subtitle}
                      </p>
                    )}
                    {ctaUrl && (
                      <Link
                        href={localizeHref(ctaUrl, activeLocale)}
                        className="inline-flex items-center gap-2 bg-[var(--site-accent)] px-7 py-3.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:opacity-90"
                      >
                        <span>{String(block.ctaLabel || t.getStarted)}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </div>
                  <div className="lg:col-span-5">
                    {heroImageUrl ? (
                      <div className="overflow-hidden rounded border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
                        <img
                          src={heroImageUrl}
                          alt={heroImageAlt}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[4/3] flex-col justify-between rounded border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] p-6">
                        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--site-accent)]">
                          {siteTheme?.preview?.badge ?? 'Lookbook'}
                        </span>
                        <div className="space-y-2">
                          <div className="h-3 w-1/3 rounded bg-[var(--site-accent)]/35" />
                          <div className="h-7 w-4/5 rounded bg-[var(--pub-ink)]/80" />
                          <div className="h-3 w-2/3 rounded bg-[var(--pub-subtle)]/30" />
                        </div>
                        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--pub-subtle)]">
                          {t.heroMeta[0]}
                        </span>
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (sectionLayout === 'corporate-split') {
              return (
                <section
                  key={key}
                  id={sectionId}
                  className="scroll-mt-24 grid items-center gap-10 rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 text-left sm:p-12 lg:grid-cols-12"
                >
                  <div className="space-y-5 lg:col-span-7">
                    {typeof block.badge === 'string' && block.badge.trim() && (
                      <span className="inline-flex items-center gap-2 rounded-md bg-[var(--site-accent)]/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--site-accent)]">
                        {block.badge}
                      </span>
                    )}
                    <h1 className="rvcms-display text-4xl font-bold leading-[1.08] tracking-tight text-[var(--pub-ink)] sm:text-5xl">
                      {String(block.headline ?? '')}
                    </h1>
                    {typeof block.subtitle === 'string' && block.subtitle.trim() && (
                      <p className="max-w-xl text-base leading-relaxed text-[var(--pub-muted)]">
                        {block.subtitle}
                      </p>
                    )}
                    {ctaUrl && (
                      <Link
                        href={localizeHref(ctaUrl, activeLocale)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[var(--site-accent)] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-95"
                      >
                        <span>{String(block.ctaLabel || t.getStarted)}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </div>
                  <aside className="rounded-xl border border-[var(--pub-border)] bg-[var(--pub-canvas)] p-6 lg:col-span-5">
                    {heroImageUrl && (
                      <div className="mb-4 overflow-hidden rounded-lg border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
                        <img
                          src={heroImageUrl}
                          alt={heroImageAlt}
                          className="aspect-[16/10] w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--site-accent)]">
                      {activeLocale === 'id' ? 'Ringkasan Platform' : 'Platform Highlights'}
                    </div>
                    <ul className="mt-4 space-y-3 text-sm font-medium text-[var(--pub-ink)]">
                      {t.heroMeta.map((label, hi) => (
                        <li key={hi} className="flex items-center gap-2.5">
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--site-accent)]/15 text-xs font-bold text-[var(--site-accent)]">
                            ✓
                          </span>
                          <span>{label}</span>
                        </li>
                      ))}
                    </ul>
                  </aside>
                </section>
              );
            }

            if (heroStyle === 'minimal-prose') {
              return (
                <section
                  key={key}
                  id={sectionId}
                  className="rvcms-hero-grid scroll-mt-24 border-b border-[var(--pub-border)] py-10 text-left"
                >
                  {typeof block.badge === 'string' && block.badge.trim() && (
                    <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--site-accent)]">
                      {block.badge}
                    </div>
                  )}
                  <h1 className="rvcms-display mt-3 text-4xl font-normal leading-[1.1] tracking-tight text-[var(--pub-ink)] sm:text-5xl">
                    {String(block.headline ?? '')}
                  </h1>
                  {typeof block.subtitle === 'string' && block.subtitle.trim() && (
                    <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[var(--pub-muted)]">
                      {block.subtitle}
                    </p>
                  )}
                  {ctaUrl && (
                    <div className="mt-6">
                      <Link
                        href={localizeHref(ctaUrl, activeLocale)}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--site-accent)] underline underline-offset-4"
                      >
                        <span>{String(block.ctaLabel || t.getStarted)}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  )}
                  {heroImageUrl && (
                    <div className="mt-8 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
                      <img
                        src={heroImageUrl}
                        alt={heroImageAlt}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </div>
                  )}
                </section>
              );
            }

            return (
              <section
                key={key}
                id={sectionId}
                className="rvcms-hero-grid relative scroll-mt-24 overflow-hidden rounded-[28px] border border-[var(--pub-border)] px-6 py-16 text-center shadow-[0_24px_60px_-34px_rgba(24,21,18,0.22)] sm:px-12 sm:py-24"
              >
                <div className="mx-auto max-w-3xl">
                  {typeof block.badge === 'string' && block.badge.trim() && (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[var(--site-accent,#0f766e)]/25 bg-[var(--pub-surface)]/80 px-3.5 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--site-accent,#0f766e)] backdrop-blur-sm">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--site-accent,#0f766e)]"
                      />
                      {block.badge}
                    </span>
                  )}
                  <h1 className="rvcms-display mt-6 text-4xl font-normal leading-[1.06] tracking-tight text-[var(--pub-ink)] sm:text-6xl">
                    {String(block.headline ?? '')}
                  </h1>
                  {typeof block.subtitle === 'string' &&
                    block.subtitle.trim() && (
                      <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--pub-muted)] sm:text-lg">
                        {block.subtitle}
                      </p>
                    )}
                  {ctaUrl && (
                    <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                      <Link
                        href={localizeHref(ctaUrl, activeLocale)}
                        className="inline-flex items-center gap-2 rounded-full bg-[var(--site-accent,#0f766e)] px-7 py-3.5 text-sm font-semibold text-white shadow-[0_14px_30px_-14px_var(--site-accent,#0f766e)] transition duration-200 hover:-translate-y-0.5 hover:opacity-95"
                      >
                        <span>{String(block.ctaLabel || t.getStarted)}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  )}
                </div>

                {heroImageUrl && (
                  <div className="mx-auto mt-10 max-w-4xl overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
                    <img
                      src={heroImageUrl}
                      alt={heroImageAlt}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  </div>
                )}

                <div className="mx-auto mt-14 flex max-w-xl flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-[var(--pub-border-subtle)] pt-6 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--pub-subtle)]">
                  <span>{t.heroMeta[0]}</span>
                  <span aria-hidden="true" className="opacity-45">
                    •
                  </span>
                  <span>{t.heroMeta[1]}</span>
                  <span aria-hidden="true" className="opacity-45">
                    •
                  </span>
                  <span>{t.heroMeta[2]}</span>
                </div>
              </section>
            );
          }

          case 'features': {
            const items = Array.isArray(block.items)
              ? (block.items as Array<Record<string, unknown>>)
              : [];
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-10">
                <SectionHeader eyebrow={t.capabilities} heading={heading} />
                <div
                  className={
                    sectionLayout === 'swiss-grid'
                      ? 'grid border-2 border-[var(--pub-border)] sm:grid-cols-2 lg:grid-cols-3'
                      : sectionLayout === 'editorial-rows'
                        ? 'grid gap-x-10 sm:grid-cols-2'
                        : sectionLayout === 'corporate-split'
                          ? 'grid gap-5 sm:grid-cols-2'
                          : sectionLayout === 'single-column'
                            ? 'grid gap-0 divide-y divide-[var(--pub-border)] border-y border-[var(--pub-border)]'
                            : 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'
                  }
                >
                  {items.map((item, i) => {
                    const itemImageUrl = safeMediaUrl(item.imageUrl);
                    const itemImageAlt =
                      typeof item.imageAlt === 'string' && item.imageAlt.trim()
                        ? item.imageAlt.trim()
                        : String(item.title ?? '');
                    return (
                    <article
                      key={i}
                      className={
                        sectionLayout === 'bento'
                          ? `group relative overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)]/80 p-7 backdrop-blur-md transition hover:border-[var(--site-accent)]/60 ${i === 0 ? 'lg:col-span-2 lg:p-9' : ''}`
                          : sectionLayout === 'swiss-grid'
                            ? 'border border-[var(--pub-border)] bg-[var(--pub-surface)] p-6 transition hover:bg-[var(--site-accent)]/5'
                            : sectionLayout === 'editorial-rows'
                              ? 'grid grid-cols-[auto_1fr] gap-x-5 border-t border-[var(--pub-border)] py-6'
                              : sectionLayout === 'corporate-split'
                                ? 'grid grid-cols-[auto_1fr] gap-x-4 rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-6'
                                : sectionLayout === 'single-column'
                                  ? 'py-5'
                                  : 'group relative overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-6 shadow-[0_12px_30px_-24px_rgba(24,21,18,0.28)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--site-accent,#0f766e)]/45 sm:p-7'
                      }
                    >
                      {sectionLayout === 'classic-grid' && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-[var(--site-accent,#0f766e)] transition duration-300 group-hover:scale-x-100"
                        />
                      )}
                      {itemImageUrl && (
                        <div
                          className={`mb-4 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] ${
                            sectionLayout === 'editorial-rows' ||
                            sectionLayout === 'corporate-split'
                              ? 'col-span-2'
                              : ''
                          }`}
                        >
                          <img
                            src={itemImageUrl}
                            alt={itemImageAlt}
                            className="aspect-[16/10] w-full object-cover"
                          />
                        </div>
                      )}
                      {sectionLayout !== 'single-column' && (
                        <span
                          className={
                            sectionLayout === 'editorial-rows'
                              ? 'rvcms-display row-span-2 text-3xl text-[var(--site-accent)]'
                              : `inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-[var(--site-accent,#0f766e)]/25 bg-[var(--site-accent,#0f766e)]/10 px-2 font-mono text-xs font-semibold tabular-nums text-[var(--site-accent,#0f766e)] ${sectionLayout === 'corporate-split' ? 'row-span-2' : ''}`
                          }
                        >
                          {String(i + 1).padStart(2, '0')}
                        </span>
                      )}
                      <h3
                        className={`${
                          sectionLayout === 'editorial-rows' ||
                          sectionLayout === 'corporate-split' ||
                          sectionLayout === 'single-column'
                            ? 'mt-0'
                            : 'mt-5'
                        } ${sectionLayout === 'bento' && i === 0 ? 'text-2xl' : 'text-lg'} font-semibold tracking-tight text-[var(--pub-ink)]`}
                      >
                        {String(item.title ?? '')}
                      </h3>
                      {typeof item.description === 'string' && (
                        <p className="mt-2 text-sm leading-relaxed text-[var(--pub-muted)]">
                          {item.description}
                        </p>
                      )}
                    </article>
                    );
                  })}
                </div>
              </section>
            );
          }

          case 'pricing': {
            const plans = Array.isArray(block.plans)
              ? (block.plans as Array<Record<string, unknown>>)
              : [];
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-10">
                <SectionHeader eyebrow={t.pricing} heading={heading} />
                <div className="grid items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {plans.map((plan, i) => {
                    const isFeatured = plans.length === 3 && i === 1;
                    const featureLines =
                      typeof plan.features === 'string'
                        ? plan.features
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean)
                        : [];
                    return (
                      <div
                        key={i}
                        className={`relative flex flex-col rounded-3xl border p-7 transition duration-200 ${
                          isFeatured
                            ? 'border-[#181512] bg-[#181512] text-[#faf7f2] shadow-[0_28px_60px_-28px_rgba(24,21,18,0.55)] lg:-my-2 lg:py-9'
                            : 'border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-ink)] shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="rvcms-display text-2xl font-normal tracking-tight">
                            {String(plan.name ?? '')}
                          </h3>
                          {isFeatured && (
                            <span className="shrink-0 rounded-full bg-[var(--site-accent,#0f766e)] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
                              {t.popular}
                            </span>
                          )}
                        </div>
                        <div
                          className={`mt-4 font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                            isFeatured
                              ? 'text-white'
                              : 'text-[var(--site-accent,#0f766e)]'
                          }`}
                        >
                          {String(plan.price ?? '')}
                        </div>
                        <div
                          className={`my-6 h-px ${
                            isFeatured ? 'bg-white/15' : 'bg-[var(--pub-border-subtle)]'
                          }`}
                        />
                        {featureLines.length > 0 && (
                          <ul
                            className={`flex-1 space-y-3 text-sm leading-snug ${
                              isFeatured ? 'text-[#e7e2d9]' : 'text-[var(--pub-muted)]'
                            }`}
                          >
                            {featureLines.map((line, li) => (
                              <li key={li} className="flex items-start gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                    isFeatured
                                      ? 'bg-[var(--site-accent,#0f766e)] text-white'
                                      : 'bg-[var(--site-accent,#0f766e)]/15 text-[var(--site-accent,#0f766e)]'
                                  }`}
                                >
                                  ✓
                                </span>
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {typeof plan.ctaUrl === 'string' &&
                          plan.ctaUrl.trim() && (
                            <Link
                              href={localizeHref(plan.ctaUrl.trim(), activeLocale)}
                              className={`mt-8 inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-semibold transition duration-200 hover:-translate-y-0.5 ${
                                isFeatured
                                  ? 'bg-[var(--site-accent,#0f766e)] text-white hover:opacity-95'
                                  : 'border border-[var(--pub-border)] bg-[var(--pub-input-bg)] text-[var(--pub-ink)] hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--site-accent,#0f766e)]'
                              }`}
                            >
                              {String(plan.ctaLabel || t.choosePlan)}
                            </Link>
                          )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          }

          case 'faq': {
            const items = Array.isArray(block.items)
              ? (block.items as Array<Record<string, unknown>>)
              : [];
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            const faqHeadingId = heading ? `faq-heading-${idx}` : undefined;
            return (
              <section
                key={key}
                id={sectionId}
                aria-labelledby={faqHeadingId}
                aria-label={faqHeadingId ? undefined : 'Frequently Asked Questions'}
                className={
                  sectionLayout === 'corporate-split'
                    ? 'scroll-mt-24 grid gap-8 lg:grid-cols-12 lg:items-start'
                    : 'mx-auto max-w-3xl scroll-mt-24 space-y-8'
                }
              >
                <div className={sectionLayout === 'corporate-split' ? 'lg:col-span-4 lg:sticky lg:top-24 text-left' : ''}>
                  <SectionHeader
                    eyebrow={t.questions}
                    heading={heading}
                    headingId={faqHeadingId}
                  />
                </div>
                <div
                  className={`${sectionLayout === 'corporate-split' ? 'lg:col-span-8' : ''} divide-y divide-[var(--pub-border-subtle)] overflow-hidden rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)]`}
                >
                  {items.map((item, i) => (
                    <details key={i} className="rvcms-faq-details group px-6 py-5">
                      <summary className="flex cursor-pointer items-center gap-3 text-left text-[15px] font-semibold text-[var(--pub-ink)] transition hover:text-[var(--site-accent,#0f766e)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--site-accent,#0f766e)]">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 16 16"
                          className="rvcms-faq-chevron h-4 w-4 shrink-0 text-[var(--site-accent,#0f766e)]"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M6 3.5L10.5 8L6 12.5" />
                        </svg>
                        <span>{String(item.question ?? '')}</span>
                      </summary>
                      <div className="pl-7 pt-3 text-sm leading-relaxed text-[var(--pub-muted)]">
                        {String(item.answer ?? '')}
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            );
          }

          case 'cta': {
            const btnUrl =
              typeof block.buttonUrl === 'string' ? block.buttonUrl.trim() : '';
            const bgImageUrl = safeMediaUrl(block.backgroundImageUrl);
            const hasLightText =
              sectionLayout !== 'single-column' || Boolean(bgImageUrl);
            return (
              <section
                key={key}
                id={sectionId}
                className={
                  sectionLayout === 'single-column'
                    ? `relative scroll-mt-24 overflow-hidden rounded-xl border border-[var(--pub-border)] p-8 text-left ${
                        bgImageUrl
                          ? 'bg-[#181512] text-[#faf7f2]'
                          : 'bg-[var(--pub-surface)]'
                      }`
                    : 'rvcms-cta-glow relative scroll-mt-24 overflow-hidden rounded-[28px] px-6 py-16 text-center text-[#faf7f2] shadow-[0_28px_60px_-30px_rgba(24,21,18,0.65)] sm:px-12 sm:py-20'
                }
              >
                {bgImageUrl && (
                  <>
                    <img
                      src={bgImageUrl}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-black/65"
                    />
                  </>
                )}
                <div
                  className={
                    sectionLayout === 'swiss-grid'
                      ? 'relative z-10 grid items-center gap-6 text-left lg:grid-cols-12'
                      : sectionLayout === 'single-column'
                        ? 'relative z-10 space-y-4'
                        : 'relative z-10 mx-auto max-w-2xl'
                  }
                >
                  <div className={sectionLayout === 'swiss-grid' ? 'lg:col-span-7' : ''}>
                    <div
                      className={`font-mono text-[11px] uppercase tracking-[0.22em] ${
                        hasLightText
                          ? 'text-[#e7e2d9]/75'
                          : 'text-[var(--site-accent)]'
                      }`}
                    >
                      {t.ready}
                    </div>
                    <h2 className="rvcms-display mt-3 text-3xl font-normal leading-[1.1] tracking-tight sm:text-5xl">
                      {String(block.heading ?? '')}
                    </h2>
                  </div>
                  <div className={sectionLayout === 'swiss-grid' ? 'lg:col-span-5' : ''}>
                    {typeof block.description === 'string' &&
                      block.description.trim() && (
                        <p
                          className={`${sectionLayout === 'swiss-grid' ? 'mt-0' : 'mx-auto mt-4 max-w-xl'} text-sm leading-relaxed sm:text-base ${
                            hasLightText
                              ? 'text-[#d6d0c6]'
                              : 'text-[var(--pub-muted)]'
                          }`}
                        >
                          {block.description}
                        </p>
                      )}
                    {btnUrl && (
                      <div className="mt-7">
                        <Link
                          href={localizeHref(btnUrl, activeLocale)}
                          className="inline-flex items-center gap-2 rounded-full bg-[var(--site-accent,#0f766e)] px-7 py-3.5 text-sm font-semibold text-white shadow-[0_14px_30px_-12px_rgba(0,0,0,0.5)] transition duration-200 hover:-translate-y-0.5 hover:opacity-95"
                        >
                          <span>{String(block.buttonLabel || t.learnMore)}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          case 'richtext':
            return (
              <section
                key={key}
                id={sectionId}
                className="mx-auto max-w-3xl scroll-mt-24 rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)] sm:p-11"
              >
                <div className="mb-6 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--site-accent,#0f766e)]">
                  <span
                    aria-hidden="true"
                    className="h-px w-6 bg-[var(--site-accent,#0f766e)]/60"
                  />
                  <span>{t.architecture}</span>
                </div>
                <div className="border-l-2 border-[var(--site-accent,#0f766e)]/25 pl-5 sm:pl-7">
                  <TipTapRenderer doc={block.content} />
                </div>
              </section>
            );

          case 'form': {
            const slug =
              typeof block.formSlug === 'string' ? block.formSlug.trim() : '';
            if (!slug) return null;
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            return (
              <section key={key} id={sectionId} className="mx-auto max-w-2xl scroll-mt-24 space-y-8">
                <SectionHeader eyebrow={t.contact} heading={heading} />
                <DynamicFormEmbed formSlug={slug} />
              </section>
            );
          }

          case 'posts': {
            const limitNum = Number(block.limit ?? 6);
            const slice = posts.slice(
              0,
              Number.isFinite(limitNum) && limitNum > 0 ? limitNum : 6,
            );
            if (slice.length === 0) return null;
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-10">
                <SectionHeader eyebrow={t.editorial} heading={heading} />
                <div
                  className={
                    sectionLayout === 'editorial-rows'
                      ? 'grid gap-5 sm:grid-cols-2'
                      : sectionLayout === 'single-column'
                        ? 'grid gap-4'
                        : 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'
                  }
                >
                  {slice.map((post, pi) => {
                    const postSlug = encodeURIComponent(
                      String(post.slug ?? post.id ?? ''),
                    );
                    const cover =
                      post.coverImage && typeof post.coverImage === 'object'
                        ? (post.coverImage as { url?: string; alt?: string })
                        : null;
                    const coverUrl = cover?.url
                      ? safeMediaUrl(cover.url)
                      : null;
                    const category =
                      post.category && typeof post.category === 'object'
                        ? (post.category as { name?: string })
                        : null;
                    return (
                      <Link
                        key={String(post.id ?? postSlug)}
                        href={`/posts/${postSlug}?lang=${activeLocale}`}
                        className={
                          sectionLayout === 'editorial-rows' && pi === 0
                            ? 'group grid overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] transition hover:border-[var(--site-accent)]/60 sm:col-span-2 md:grid-cols-2'
                            : sectionLayout === 'single-column'
                              ? 'group flex flex-col gap-4 border-b border-[var(--pub-border)] py-5 transition hover:border-[var(--site-accent)] sm:flex-row sm:items-center'
                              : 'group flex flex-col overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_12px_30px_-24px_rgba(24,21,18,0.25)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--site-accent,#0f766e)]/60'
                        }
                      >
                        {coverUrl && (
                          <div
                            className={
                              sectionLayout === 'single-column'
                                ? 'h-28 w-full shrink-0 overflow-hidden rounded-lg bg-[var(--pub-surface-alt)] sm:w-44'
                                : sectionLayout === 'editorial-rows' && pi === 0
                                  ? 'h-64 w-full overflow-hidden bg-[var(--pub-surface-alt)] md:h-full'
                                  : 'h-44 w-full overflow-hidden bg-[var(--pub-surface-alt)]'
                            }
                          >
                            <img
                              src={coverUrl}
                              alt={String(cover?.alt ?? post.title ?? '')}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                            />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col p-6">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--pub-subtle)]">
                            {category?.name && (
                              <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                                {category.name}
                              </span>
                            )}
                            <span>/{String(post.slug ?? '')}</span>
                          </div>
                          <h3 className="rvcms-display mt-3 text-xl font-normal leading-snug text-[var(--pub-ink)] transition group-hover:text-[var(--site-accent,#0f766e)]">
                            {String(post.title ?? 'Untitled')}
                          </h3>
                          {typeof post.excerpt === 'string' && (
                            <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-[var(--pub-muted)]">
                              {post.excerpt}
                            </p>
                          )}
                          <div className="mt-auto pt-5 text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                            {t.readArticle}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
                <div className="flex justify-center pt-2">
                  <Link
                    href={localizeHref('/posts', activeLocale)}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] px-5 py-2.5 text-xs font-semibold text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--site-accent,#0f766e)]"
                  >
                    <span>
                      {activeLocale === 'id'
                        ? 'Lihat semua artikel'
                        : 'View all articles'}
                    </span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </section>
            );
          }

          case 'stats': {
            const items = Array.isArray(block.items)
              ? (block.items as Array<Record<string, unknown>>)
              : [];
            if (items.length === 0) return null;
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            const colClass =
              items.length <= 2
                ? 'sm:grid-cols-2'
                : items.length === 3
                  ? 'sm:grid-cols-3'
                  : 'grid-cols-2 lg:grid-cols-4';
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-8">
                {heading && (
                  <SectionHeader eyebrow={t.stats} heading={heading} />
                )}
                <div
                  className={
                    sectionLayout === 'bento'
                      ? `grid ${colClass} gap-4`
                      : `grid ${colClass} divide-y divide-[var(--pub-border-subtle)] overflow-hidden rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_12px_30px_-24px_rgba(24,21,18,0.2)] sm:divide-x sm:divide-y-0`
                  }
                >
                  {items.map((item, i) => (
                    <div
                      key={i}
                      className={
                        sectionLayout === 'bento'
                          ? 'flex flex-col items-center justify-center rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)]/75 px-6 py-8 text-center backdrop-blur-md'
                          : 'flex flex-col items-center justify-center px-6 py-8 text-center'
                      }
                    >
                      <div className="rvcms-display text-4xl font-normal tracking-tight tabular-nums text-[var(--site-accent,#0f766e)] sm:text-5xl">
                        {String(item.value ?? '')}
                      </div>
                      <div className="mt-2 text-sm font-semibold text-[var(--pub-ink)]">
                        {String(item.label ?? '')}
                      </div>
                      {typeof item.note === 'string' && item.note.trim() && (
                        <div className="mt-1 text-xs text-[var(--pub-subtle)]">
                          {item.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case 'testimonials': {
            const items = Array.isArray(block.items)
              ? (block.items as Array<Record<string, unknown>>)
              : [];
            if (items.length === 0) return null;
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-10">
                <SectionHeader eyebrow={t.testimonials} heading={heading} />
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item, i) => {
                    const author = String(item.author ?? 'Anonymous');
                    const initial = author.trim().charAt(0).toUpperCase() || 'A';
                    const avatarUrl = safeMediaUrl(item.avatarUrl);
                    return (
                      <figure
                        key={i}
                        className="flex flex-col rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-6 shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)] sm:p-7"
                      >
                        <div
                          aria-hidden="true"
                          className="font-serif text-5xl leading-none text-[var(--site-accent,#0f766e)]/50"
                        >
                          “
                        </div>
                        <blockquote className="mt-2 flex-1 text-[15px] leading-relaxed text-[var(--pub-ink)]/90">
                          {String(item.quote ?? '')}
                        </blockquote>
                        <figcaption className="mt-6 flex items-center gap-3 border-t border-[var(--pub-border-subtle)] pt-4">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={author}
                              className="h-9 w-9 shrink-0 rounded-full border border-[var(--pub-border)] object-cover"
                            />
                          ) : (
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--site-accent,#0f766e)]/15 font-mono text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                              {initial}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-[var(--pub-ink)]">
                              {author}
                            </div>
                            {typeof item.role === 'string' &&
                              item.role.trim() && (
                                <div className="truncate text-xs text-[var(--pub-subtle)]">
                                  {item.role}
                                </div>
                              )}
                          </div>
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              </section>
            );
          }

          case 'split': {
            const imageUrl = safeMediaUrl(block.imageUrl);
            const imageAlt =
              typeof block.imageAlt === 'string' && block.imageAlt.trim()
                ? block.imageAlt.trim()
                : String(block.heading ?? 'Feature preview');
            const imageLeft = block.imagePosition === 'left';
            const ctaUrl =
              typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
            return (
              <section
                key={key}
                id={sectionId}
                className="scroll-mt-24 overflow-hidden rounded-[28px] border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_18px_40px_-28px_rgba(24,21,18,0.22)]"
              >
                <div className="grid items-center gap-8 p-7 sm:p-10 lg:grid-cols-12 lg:gap-12">
                  <div
                    className={`space-y-5 lg:col-span-6 ${imageLeft ? 'lg:order-2' : 'lg:order-1'}`}
                  >
                    {typeof block.eyebrow === 'string' &&
                      block.eyebrow.trim() && (
                        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--site-accent,#0f766e)]/25 bg-[var(--site-accent,#0f766e)]/10 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--site-accent,#0f766e)]">
                          {block.eyebrow}
                        </span>
                      )}
                    <h2 className="rvcms-display text-3xl font-normal leading-[1.12] tracking-tight text-[var(--pub-ink)] sm:text-4xl">
                      {String(block.heading ?? '')}
                    </h2>
                    {typeof block.body === 'string' && block.body.trim() && (
                      <p className="text-base leading-relaxed text-[var(--pub-muted)]">
                        {block.body}
                      </p>
                    )}
                    {ctaUrl && (
                      <div className="pt-2">
                        <Link
                          href={localizeHref(ctaUrl, activeLocale)}
                          className="inline-flex items-center gap-2 rounded-full bg-[var(--site-accent,#0f766e)] px-6 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:opacity-95"
                        >
                          <span>{String(block.ctaLabel || t.learnMore)}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    )}
                  </div>

                  <div
                    className={`lg:col-span-6 ${imageLeft ? 'lg:order-1' : 'lg:order-2'}`}
                  >
                    {imageUrl ? (
                      <div className="overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
                        <img
                          src={imageUrl}
                          alt={imageAlt}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="rvcms-hero-grid flex aspect-[4/3] w-full flex-col justify-between rounded-2xl border border-[var(--pub-border)] p-6">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--pub-border)]" />
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--pub-border)]" />
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--site-accent,#0f766e)]" />
                        </div>
                        <div className="space-y-2.5">
                          <div className="h-3 w-2/5 rounded-full bg-[var(--site-accent,#0f766e)]/30" />
                          <div className="h-6 w-4/5 rounded-lg bg-[var(--pub-ink)]/80" />
                          <div className="h-3 w-3/4 rounded-full bg-[var(--pub-subtle)]/30" />
                          <div className="h-3 w-1/2 rounded-full bg-[var(--pub-subtle)]/25" />
                        </div>
                        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--pub-subtle)]">
                          {t.mediaPlaceholder}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          case 'gallery': {
            const rawItems = Array.isArray(block.items)
              ? (block.items as Array<Record<string, unknown>>)
              : [];
            const items: GalleryItem[] = rawItems
              .map((it) => ({
                imageUrl: safeMediaUrl(it.imageUrl) ?? '',
                caption:
                  typeof it.caption === 'string' && it.caption.trim()
                    ? it.caption.trim()
                    : undefined,
                alt:
                  typeof it.alt === 'string' && it.alt.trim()
                    ? it.alt.trim()
                    : undefined,
              }))
              .filter((it) => Boolean(it.imageUrl));
            if (items.length === 0) return null;
            const heading =
              typeof block.heading === 'string' && block.heading.trim()
                ? block.heading.trim()
                : undefined;
            const colsRaw = Number(block.columns ?? 3);
            const columns: 2 | 3 | 4 =
              colsRaw === 2 ? 2 : colsRaw === 4 ? 4 : 3;
            return (
              <section key={key} id={sectionId} className="scroll-mt-24 space-y-10">
                <SectionHeader eyebrow={t.gallery} heading={heading} />
                <GalleryLightbox
                  items={items}
                  columns={columns}
                  activeLocale={activeLocale}
                />
              </section>
            );
          }

          default:
            return null;
        }
        })();
        if (!content) return null;
        return (
          <div key={key} {...rvcmsBlockProps('sections', idx, block.blockType)}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
