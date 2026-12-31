import type { ResolvedSiteTheme } from '@rvcms/core';
import type { ComponentType, ReactNode } from 'react';
import { rvcmsBlockProps } from '../visual-editing/protocol.js';
import { RVCMSFormEmbed, RVCMSGalleryLightbox, type RVCMSGalleryItem } from './client.js';
import { safeThemeHref, safeThemeMediaUrl } from './resolve.js';

export type RVCMSBlockRecord = {
  blockType?: string;
  [key: string]: unknown;
};

export interface RVCMSBlockRenderContext {
  block: RVCMSBlockRecord;
  index: number;
  theme: ResolvedSiteTheme;
  posts: Array<Record<string, unknown>>;
  activeLocale: string;
  sectionId?: string;
}

export type RVCMSBlockComponent = ComponentType<RVCMSBlockRenderContext>;

export type RVCMSBlockComponentOverrides = Partial<
  Record<
    | 'hero'
    | 'features'
    | 'stats'
    | 'split'
    | 'testimonials'
    | 'richtext'
    | 'pricing'
    | 'posts'
    | 'gallery'
    | 'faq'
    | 'form'
    | 'cta'
    | string,
    RVCMSBlockComponent
  >
>;

interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TipTapMark[];
  content?: TipTapNode[];
}

function renderInline(nodes: TipTapNode[] | undefined): ReactNode {
  if (!Array.isArray(nodes)) return null;
  return nodes.map((node, idx) => {
    if (node.type === 'hardBreak') return <br key={idx} />;
    if (node.type !== 'text') return renderTipTapNode(node, idx);
    let el: ReactNode = node.text ?? '';
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') el = <strong>{el}</strong>;
      else if (mark.type === 'italic') el = <em>{el}</em>;
      else if (mark.type === 'code') el = <code>{el}</code>;
      else if (mark.type === 'link') {
        el = (
          <a href={safeThemeHref(mark.attrs?.href)} rel="noopener noreferrer">
            {el}
          </a>
        );
      }
    }
    return <span key={idx}>{el}</span>;
  });
}

function renderTipTapNode(node: TipTapNode, key: number): ReactNode {
  switch (node.type) {
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2);
      if (level <= 2) return <h2 key={key}>{renderInline(node.content)}</h2>;
      return <h3 key={key}>{renderInline(node.content)}</h3>;
    }
    case 'paragraph':
      return <p key={key}>{renderInline(node.content)}</p>;
    case 'bulletList':
      return (
        <ul key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderTipTapNode(c, j))}</li>
          ))}
        </ul>
      );
    case 'orderedList':
      return (
        <ol key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderTipTapNode(c, j))}</li>
          ))}
        </ol>
      );
    case 'blockquote':
      return (
        <blockquote key={key}>
          {(node.content ?? []).map((c, i) => renderTipTapNode(c, i))}
        </blockquote>
      );
    case 'codeBlock':
      return (
        <pre key={key}>
          <code>{(node.content ?? []).map((c) => c.text ?? '').join('')}</code>
        </pre>
      );
    case 'image': {
      const src = safeThemeMediaUrl(node.attrs?.src);
      if (!src) return null;
      return (
        <img
          key={key}
          src={src}
          alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''}
        />
      );
    }
    default:
      return null;
  }
}

export function RVCMSTipTapContent({ doc }: { doc: unknown }) {
  if (!doc || typeof doc !== 'object') return null;
  const root = doc as TipTapNode;
  if (!Array.isArray(root.content)) return null;
  return (
    <div className="rv-tiptap-content">
      {root.content.map((block, idx) => renderTipTapNode(block, idx))}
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
    notes: 'Editorial Notes',
    ready: 'Ready to ship',
    readArticle: 'Read article →',
    getStarted: 'Get Started',
    choosePlan: 'Choose Plan',
    learnMore: 'Learn More',
    viewAllPosts: 'View all articles',
    heroMeta: [
      'Modular Block Engine',
      'Live Split Preview',
      '100% Editable in Studio',
    ],
    trustStrip: [
      'Type-Safe Schema',
      'Enterprise RBAC',
      'Global Edge Ready',
      'Instant Revalidation',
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
    notes: 'Catatan Editorial',
    ready: 'Siap Meluncur',
    readArticle: 'Baca artikel →',
    getStarted: 'Mulai Sekarang',
    choosePlan: 'Pilih Paket',
    learnMore: 'Selengkapnya',
    viewAllPosts: 'Lihat semua artikel',
    heroMeta: [
      'Engine Blok Modular',
      'Live Split Preview',
      '100% Bisa Diedit di Studio',
    ],
    trustStrip: [
      'Schema Type-Safe',
      'RBAC Enterprise',
      'Siap Deploy Global',
      'Revalidasi Instan',
    ],
    mediaPlaceholder: 'Tambahkan URL gambar di Studio untuk pratinjau media',
  },
} as const;

function SectionHeader({
  eyebrow,
  heading,
  headingId,
  showLines,
}: {
  eyebrow: string;
  heading?: string;
  headingId?: string;
  showLines: boolean;
}) {
  return (
    <div className="rv-section-header">
      <div className="rv-eyebrow">
        {showLines ? <span className="rv-eyebrow-line" aria-hidden="true" /> : null}
        <span>{eyebrow}</span>
        {showLines ? <span className="rv-eyebrow-line" aria-hidden="true" /> : null}
      </div>
      {heading ? (
        <h2 id={headingId} className="rv-section-title">
          {heading}
        </h2>
      ) : null}
    </div>
  );
}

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

export interface RVCMSBlockRendererProps {
  blocks: unknown;
  theme: ResolvedSiteTheme;
  posts?: Array<Record<string, unknown>>;
  activeLocale?: string;
  components?: RVCMSBlockComponentOverrides;
  fieldName?: string;
  apiBasePath?: string;
  showAllPostsLink?: boolean;
}

export function RVCMSBlockRenderer({
  blocks: rawBlocks,
  theme,
  posts = [],
  activeLocale = 'en',
  components,
  fieldName = 'sections',
  apiBasePath = '/api/cms',
  showAllPostsLink = false,
}: RVCMSBlockRendererProps) {
  const blocks = Array.isArray(rawBlocks)
    ? (rawBlocks as RVCMSBlockRecord[])
    : [];
  if (blocks.length === 0) return null;

  const t = activeLocale === 'id' ? COPY.id : COPY.en;
  const showEyebrowLines = theme.customValues.showEyebrowLines !== false;
  const showHeroMeta = theme.customValues.showHeroMeta !== false;
  const showTrustStrip = theme.customValues.showTrustStrip === true;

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
    <div className="rv-sections">
      {blocks.map((block, idx) => {
        const blockType = typeof block.blockType === 'string' ? block.blockType : undefined;
        const key = `${blockType ?? 'block'}-${idx}`;
        const sectionId = getAnchorId(blockType);

        const CustomOverride = blockType ? components?.[blockType] : undefined;
        if (CustomOverride) {
          return (
            <div key={key} {...rvcmsBlockProps(fieldName, idx, blockType)}>
              <CustomOverride
                block={block}
                index={idx}
                theme={theme}
                posts={posts}
                activeLocale={activeLocale}
                sectionId={sectionId}
              />
            </div>
          );
        }

        const content = (() => {
          switch (blockType) {
            case 'hero': {
              const headline = String(block.headline ?? block.heading ?? '');
              const subtitle = String(block.subtitle ?? block.subheading ?? '').trim();
              const badge = typeof block.badge === 'string' ? block.badge.trim() : '';
              const ctaUrl = typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
              const heroImageUrl = safeThemeMediaUrl(block.imageUrl);
              const heroImageAlt =
                typeof block.imageAlt === 'string' && block.imageAlt.trim()
                  ? block.imageAlt.trim()
                  : headline || 'Hero visual';
              const heroStyle = theme.layout.heroStyle;
              const sectionLayout = theme.layout.sectionLayout ?? 'classic-grid';

              if (heroStyle === 'bold-brutalist') {
                return (
                  <section id={sectionId} className="rv-hero rv-hero-poster rv-section-block">
                    <div className="rv-hero-poster-main">
                      {badge ? (
                        <span className="rv-badge">
                          <span className="rv-badge-dot" aria-hidden="true" />
                          <span>{badge}</span>
                        </span>
                      ) : null}
                      <h1 className="rv-hero-title">
                        {headline || 'Build faster with rvcms'}
                      </h1>
                    </div>
                    <div className="rv-hero-poster-side">
                      {subtitle ? <p className="rv-hero-subtitle">{subtitle}</p> : null}
                      {ctaUrl ? (
                        <div className="rv-hero-actions">
                          <a
                            href={localizeHref(ctaUrl, activeLocale)}
                            className="rv-btn rv-btn-lg"
                          >
                            <span>{String(block.ctaLabel || t.getStarted)}</span>
                            <span aria-hidden="true">→</span>
                          </a>
                        </div>
                      ) : null}
                    </div>
                    {heroImageUrl ? (
                      <div className="rv-hero-poster-media">
                        <img
                          src={heroImageUrl}
                          alt={heroImageAlt}
                          className="rv-hero-media-img"
                        />
                      </div>
                    ) : null}
                  </section>
                );
              }

              if (heroStyle === 'split-showcase') {
                return (
                  <section id={sectionId} className="rv-hero rv-hero-split rv-section-block">
                    <div className="rv-hero-split-copy">
                      {badge ? (
                        <span className="rv-badge">
                          <span className="rv-badge-dot" aria-hidden="true" />
                          <span>{badge}</span>
                        </span>
                      ) : null}
                      <h1 className="rv-hero-title">
                        {headline || 'Build faster with rvcms'}
                      </h1>
                      {subtitle ? <p className="rv-hero-subtitle">{subtitle}</p> : null}
                      {ctaUrl ? (
                        <div className="rv-hero-actions">
                          <a
                            href={localizeHref(ctaUrl, activeLocale)}
                            className="rv-btn rv-btn-lg"
                          >
                            <span>{String(block.ctaLabel || t.getStarted)}</span>
                            <span aria-hidden="true">→</span>
                          </a>
                        </div>
                      ) : null}
                    </div>
                    <div
                      className="rv-hero-split-visual"
                      aria-hidden={heroImageUrl ? undefined : true}
                    >
                      {heroImageUrl ? (
                        <div className="rv-split-frame">
                          <img
                            src={heroImageUrl}
                            alt={heroImageAlt}
                            className="rv-split-img"
                          />
                        </div>
                      ) : (
                        <div className="rv-split-placeholder">
                          <div className="rv-placeholder-dots">
                            <span />
                            <span />
                            <span />
                          </div>
                          <div className="rv-placeholder-bars">
                            <div className="rv-placeholder-bar rv-placeholder-bar-accent" />
                            <div className="rv-placeholder-bar rv-placeholder-bar-title" />
                            <div className="rv-placeholder-bar" style={{ width: '72%' }} />
                          </div>
                          <div className="rv-placeholder-caption">
                            {theme.preview?.badge ?? 'Collection Showcase'}
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                );
              }

              if (
                heroStyle === 'clean-centered' &&
                sectionLayout === 'corporate-split'
              ) {
                return (
                  <section id={sectionId} className="rv-hero rv-hero-corporate rv-section-block">
                    <div className="rv-hero-corporate-copy">
                      {badge ? (
                        <span className="rv-badge">
                          <span className="rv-badge-dot" aria-hidden="true" />
                          <span>{badge}</span>
                        </span>
                      ) : null}
                      <h1 className="rv-hero-title">
                        {headline || 'Build faster with rvcms'}
                      </h1>
                      {subtitle ? <p className="rv-hero-subtitle">{subtitle}</p> : null}
                      {ctaUrl ? (
                        <div className="rv-hero-actions">
                          <a
                            href={localizeHref(ctaUrl, activeLocale)}
                            className="rv-btn rv-btn-lg"
                          >
                            <span>{String(block.ctaLabel || t.getStarted)}</span>
                            <span aria-hidden="true">→</span>
                          </a>
                        </div>
                      ) : null}
                    </div>
                    <aside className="rv-hero-corporate-panel">
                      {heroImageUrl ? (
                        <div className="rv-hero-corporate-media">
                          <img
                            src={heroImageUrl}
                            alt={heroImageAlt}
                            className="rv-hero-media-img"
                          />
                        </div>
                      ) : null}
                      <div className="rv-corporate-panel-title">
                        {activeLocale === 'id' ? 'Ringkasan Platform' : 'Platform Highlights'}
                      </div>
                      <ul className="rv-corporate-panel-list">
                        {t.trustStrip.map((label, ti) => (
                          <li key={ti}>
                            <span className="rv-check" aria-hidden="true">✓</span>
                            <span>{label}</span>
                          </li>
                        ))}
                      </ul>
                    </aside>
                  </section>
                );
              }

              return (
                <section id={sectionId} className="rv-hero rv-section-block">
                  <div className="rv-hero-inner">
                    {badge ? (
                      <span className="rv-badge">
                        <span className="rv-badge-dot" aria-hidden="true" />
                        <span>{badge}</span>
                      </span>
                    ) : null}
                    <h1 className="rv-hero-title">
                      {headline || 'Build faster with rvcms'}
                    </h1>
                    {subtitle ? <p className="rv-hero-subtitle">{subtitle}</p> : null}
                    {ctaUrl ? (
                      <div className="rv-hero-actions">
                        <a
                          href={localizeHref(ctaUrl, activeLocale)}
                          className="rv-btn rv-btn-lg"
                        >
                          <span>{String(block.ctaLabel || t.getStarted)}</span>
                          <span aria-hidden="true">→</span>
                        </a>
                      </div>
                    ) : null}
                  </div>
                  {heroImageUrl ? (
                    <div className="rv-hero-media">
                      <img
                        src={heroImageUrl}
                        alt={heroImageAlt}
                        className="rv-hero-media-img"
                      />
                    </div>
                  ) : null}
                  {showTrustStrip ? (
                    <div className="rv-hero-meta rv-trust-strip">
                      {t.trustStrip.map((label, ti) => (
                        <span key={ti}>{label}</span>
                      ))}
                    </div>
                  ) : showHeroMeta && heroStyle !== 'minimal-prose' ? (
                    <div className="rv-hero-meta">
                      <span>{t.heroMeta[0]}</span>
                      <span aria-hidden="true">•</span>
                      <span>{t.heroMeta[1]}</span>
                      <span aria-hidden="true">•</span>
                      <span>{t.heroMeta[2]}</span>
                    </div>
                  ) : null}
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
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader
                    eyebrow={t.capabilities}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <div className="rv-features-grid">
                    {items.map((item, i) => {
                      const itemImageUrl = safeThemeMediaUrl(item.imageUrl);
                      const itemImageAlt =
                        typeof item.imageAlt === 'string' && item.imageAlt.trim()
                          ? item.imageAlt.trim()
                          : String(item.title ?? '');
                      return (
                        <article key={i} className="rv-card-item rv-feature-card">
                          {itemImageUrl ? (
                            <div className="rv-feature-media">
                              <img src={itemImageUrl} alt={itemImageAlt} />
                            </div>
                          ) : null}
                          <span className="rv-feature-index">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <h3 className="rv-feature-title">{String(item.title ?? '')}</h3>
                          {typeof item.description === 'string' && item.description.trim() ? (
                            <p className="rv-feature-desc">{item.description}</p>
                          ) : null}
                        </article>
                      );
                    })}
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
                  ? 'rv-stats-cols-2'
                  : items.length === 3
                    ? 'rv-stats-cols-3'
                    : 'rv-stats-cols-4';
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  {heading ? (
                    <SectionHeader
                      eyebrow={t.stats}
                      heading={heading}
                      showLines={showEyebrowLines}
                    />
                  ) : null}
                  <div className={`rv-stats-strip ${colClass}`}>
                    {items.map((item, i) => (
                      <div key={i} className="rv-stat-cell">
                        <div className="rv-stat-value">{String(item.value ?? '')}</div>
                        <div className="rv-stat-label">{String(item.label ?? '')}</div>
                        {typeof item.note === 'string' && item.note.trim() ? (
                          <div className="rv-stat-note">{item.note}</div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              );
            }

            case 'split': {
              const imageUrl = safeThemeMediaUrl(block.imageUrl);
              const imageAlt =
                typeof block.imageAlt === 'string' && block.imageAlt.trim()
                  ? block.imageAlt.trim()
                  : String(block.heading ?? 'Feature preview');
              const imageLeft = block.imagePosition === 'left';
              const ctaUrl = typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
              return (
                <section id={sectionId} className="rv-split rv-section-block">
                  <div className={`rv-split-grid${imageLeft ? ' rv-split-left' : ''}`}>
                    <div className="rv-split-copy">
                      {typeof block.eyebrow === 'string' && block.eyebrow.trim() ? (
                        <span className="rv-badge">{block.eyebrow}</span>
                      ) : null}
                      <h2 className="rv-split-heading">{String(block.heading ?? '')}</h2>
                      {typeof block.body === 'string' && block.body.trim() ? (
                        <p className="rv-split-body">{block.body}</p>
                      ) : null}
                      {ctaUrl ? (
                        <a
                          href={localizeHref(ctaUrl, activeLocale)}
                          className="rv-btn rv-btn-lg"
                        >
                          <span>{String(block.ctaLabel || t.learnMore)}</span>
                          <span aria-hidden="true">→</span>
                        </a>
                      ) : null}
                    </div>
                    <div className="rv-split-media">
                      {imageUrl ? (
                        <div className="rv-split-frame">
                          <img src={imageUrl} alt={imageAlt} className="rv-split-img" />
                        </div>
                      ) : (
                        <div className="rv-split-placeholder">
                          <div className="rv-placeholder-dots">
                            <span />
                            <span />
                            <span />
                          </div>
                          <div className="rv-placeholder-bars">
                            <div className="rv-placeholder-bar rv-placeholder-bar-accent" />
                            <div className="rv-placeholder-bar rv-placeholder-bar-title" />
                            <div className="rv-placeholder-bar" style={{ width: '75%' }} />
                            <div className="rv-placeholder-bar" style={{ width: '50%' }} />
                          </div>
                          <div className="rv-placeholder-caption">
                            {t.mediaPlaceholder}
                          </div>
                        </div>
                      )}
                    </div>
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
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader
                    eyebrow={t.testimonials}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <div className="rv-testimonials-grid">
                    {items.map((item, i) => {
                      const author = String(item.author ?? 'Anonymous');
                      const initial = author.trim().charAt(0).toUpperCase() || 'A';
                      const avatarUrl = safeThemeMediaUrl(item.avatarUrl);
                      return (
                        <figure key={i} className="rv-card-item rv-testimonial-card">
                          <div className="rv-quote-mark" aria-hidden="true">
                            “
                          </div>
                          <blockquote className="rv-testimonial-quote">
                            {String(item.quote ?? '')}
                          </blockquote>
                          <figcaption className="rv-testimonial-footer">
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt={author}
                                className="rv-avatar-img"
                              />
                            ) : (
                              <span className="rv-avatar">{initial}</span>
                            )}
                            <div>
                              <div className="rv-author-name">{author}</div>
                              {typeof item.role === 'string' && item.role.trim() ? (
                                <div className="rv-author-role">{item.role}</div>
                              ) : null}
                            </div>
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                </section>
              );
            }

            case 'richtext':
              return (
                <section id={sectionId} className="rv-richtext-card rv-section-block">
                  <div className="rv-richtext-eyebrow">{t.notes}</div>
                  <div className="rv-richtext-rail">
                    <RVCMSTipTapContent doc={block.content} />
                  </div>
                </section>
              );

            case 'pricing': {
              const plans = Array.isArray(block.plans)
                ? (block.plans as Array<Record<string, unknown>>)
                : [];
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader
                    eyebrow={t.pricing}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <div className="rv-pricing-grid">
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
                          className={`rv-card-item rv-pricing-card${isFeatured ? ' rv-pricing-featured' : ''}`}
                        >
                          <div className="rv-pricing-top">
                            <h3 className="rv-pricing-name">
                              {String(plan.name ?? '')}
                            </h3>
                            {isFeatured ? (
                              <span className="rv-pricing-pill">{t.popular}</span>
                            ) : null}
                          </div>
                          <div className="rv-pricing-price">
                            {String(plan.price ?? '')}
                          </div>
                          <div className="rv-pricing-divider" />
                          {featureLines.length > 0 ? (
                            <ul className="rv-pricing-features">
                              {featureLines.map((line, li) => (
                                <li key={li}>
                                  <span className="rv-check" aria-hidden="true">
                                    ✓
                                  </span>
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {typeof plan.ctaUrl === 'string' && plan.ctaUrl.trim() ? (
                            <div className="rv-pricing-cta">
                              <a
                                href={localizeHref(plan.ctaUrl, activeLocale)}
                                className={`${isFeatured ? 'rv-btn' : 'rv-btn-outline'} rv-btn-block rv-btn-lg`}
                              >
                                {String(plan.ctaLabel || t.choosePlan)}
                              </a>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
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
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader
                    eyebrow={t.editorial}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <div className="rv-posts-grid">
                    {slice.map((post) => {
                      const postSlug = encodeURIComponent(
                        String(post.slug ?? post.id ?? ''),
                      );
                      const cover =
                        post.coverImage && typeof post.coverImage === 'object'
                          ? (post.coverImage as { url?: string; alt?: string })
                          : null;
                      const coverUrl = cover?.url
                        ? safeThemeMediaUrl(cover.url)
                        : null;
                      const category =
                        post.category && typeof post.category === 'object'
                          ? (post.category as { name?: string })
                          : null;
                      const postHref =
                        activeLocale === 'id'
                          ? `/posts/${postSlug}?lang=id`
                          : `/posts/${postSlug}`;
                      return (
                        <a
                          key={String(post.id ?? postSlug)}
                          href={postHref}
                          className="rv-card-item rv-post-card"
                        >
                          {coverUrl ? (
                            <div className="rv-post-cover">
                              <img
                                src={coverUrl}
                                alt={String(cover?.alt ?? post.title ?? '')}
                              />
                            </div>
                          ) : null}
                          <div className="rv-post-body">
                            <div className="rv-post-meta">
                              {category?.name ? (
                                <span className="rv-post-cat">{category.name}</span>
                              ) : null}
                              <span className="rv-post-slug">
                                /{String(post.slug ?? '')}
                              </span>
                            </div>
                            <h3 className="rv-post-title">
                              {String(post.title ?? 'Untitled')}
                            </h3>
                            {typeof post.excerpt === 'string' && post.excerpt.trim() ? (
                              <p className="rv-post-excerpt">{post.excerpt}</p>
                            ) : null}
                            <div className="rv-post-more">{t.readArticle}</div>
                          </div>
                        </a>
                      );
                    })}
                  </div>
                  {showAllPostsLink ? (
                    <div className="rv-posts-more-wrap">
                      <a
                        href={localizeHref('/posts', activeLocale)}
                        className="rv-btn-outline"
                      >
                        <span>{t.viewAllPosts}</span>
                        <span aria-hidden="true">→</span>
                      </a>
                    </div>
                  ) : null}
                </section>
              );
            }

            case 'gallery': {
              const rawItems = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              const items: RVCMSGalleryItem[] = rawItems
                .map((it) => ({
                  imageUrl: typeof it.imageUrl === 'string' ? it.imageUrl.trim() : '',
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
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader
                    eyebrow={t.gallery}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <RVCMSGalleryLightbox
                    items={items}
                    columns={columns}
                    activeLocale={activeLocale}
                  />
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
              const isFaqSplit = theme.layout.sectionLayout === 'corporate-split';
              return (
                <section
                  id={sectionId}
                  aria-labelledby={faqHeadingId}
                  aria-label={faqHeadingId ? undefined : 'Frequently Asked Questions'}
                  className={`rv-faq-wrap rv-section-block rv-section-space${isFaqSplit ? ' rv-faq-split' : ''}`}
                >
                  <SectionHeader
                    eyebrow={t.questions}
                    heading={heading}
                    headingId={faqHeadingId}
                    showLines={showEyebrowLines}
                  />
                  <div className="rv-faq-list">
                    {items.map((item, i) => (
                      <details key={i} className="rv-faq-details">
                        <summary>
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 16 16"
                            className="rv-faq-chevron"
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
                        <div className="rv-faq-answer">
                          {String(item.answer ?? '')}
                        </div>
                      </details>
                    ))}
                  </div>
                </section>
              );
            }

            case 'form': {
              const slug =
                typeof block.formSlug === 'string' ? block.formSlug.trim() : '';
              if (!slug) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section
                  id={sectionId}
                  className="rv-form-wrap rv-section-block rv-section-space"
                >
                  <SectionHeader
                    eyebrow={t.contact}
                    heading={heading}
                    showLines={showEyebrowLines}
                  />
                  <RVCMSFormEmbed formSlug={slug} apiBasePath={apiBasePath} />
                </section>
              );
            }

            case 'cta': {
              const description = String(
                block.description ?? block.body ?? '',
              ).trim();
              const buttonUrl =
                typeof block.buttonUrl === 'string' ? block.buttonUrl.trim() : '';
              const bgImageUrl = safeThemeMediaUrl(block.backgroundImageUrl);
              const isCtaSplit = theme.layout.sectionLayout === 'swiss-grid';
              return (
                <section
                  id={sectionId}
                  className={`rv-cta-banner rv-section-block${isCtaSplit ? ' rv-cta-split' : ''}${bgImageUrl ? ' rv-cta-has-bg' : ''}`}
                >
                  {bgImageUrl ? (
                    <>
                      <img
                        src={bgImageUrl}
                        alt=""
                        aria-hidden="true"
                        className="rv-cta-bg-img"
                      />
                      <div className="rv-cta-bg-scrim" aria-hidden="true" />
                    </>
                  ) : null}
                  <div className="rv-cta-inner">
                    <div className="rv-cta-eyebrow">{t.ready}</div>
                    <h2 className="rv-cta-heading">
                      {String(block.heading ?? 'Ready to launch?')}
                    </h2>
                    {description ? <p className="rv-cta-desc">{description}</p> : null}
                    {buttonUrl ? (
                      <div className="rv-cta-actions">
                        <a
                          href={localizeHref(buttonUrl, activeLocale)}
                          className="rv-btn rv-btn-lg"
                        >
                          <span>{String(block.buttonLabel || t.learnMore)}</span>
                          <span aria-hidden="true">→</span>
                        </a>
                      </div>
                    ) : null}
                  </div>
                </section>
              );
            }

            default:
              return null;
          }
        })();

        if (!content) return null;
        return (
          <div key={key} {...rvcmsBlockProps(fieldName, idx, blockType)}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
