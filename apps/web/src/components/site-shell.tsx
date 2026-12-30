import { VisualEditingBridge } from '@rvcms/next/visual-editing';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { AnalyticsTracker } from './analytics-tracker';
import { SiteNavMobile, type MobileNavItem } from './site-nav-mobile';
import { SiteSearchTrigger } from './site-search-modal';
import { SiteThemeToggle } from './site-theme-toggle';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim())
    ? val.trim()
    : fallback;
}

export function resolveSiteThemeVars(
  settings: Record<string, unknown>,
): CSSProperties {
  return {
    '--site-accent': safeHex(settings.primaryColor, '#0f766e'),
    '--site-bg': safeHex(settings.backgroundColor, '#f6f1e9'),
  } as CSSProperties;
}

export interface SiteNavItem {
  id: string;
  label: string;
  type?: string;
  target?: string | null;
  badge?: string | null;
  description?: string | null;
  openInNewTab?: boolean | null;
  children?: SiteNavItem[];
}

export type HeaderMode = 'sticky' | 'minimal' | 'hidden';

function normalizeHeaderMode(val: unknown): HeaderMode {
  if (val === 'minimal' || val === 'hidden' || val === 'sticky') return val;
  return 'sticky';
}

function normalizeFontPairing(val: unknown): 'editorial' | 'modern' | 'technical' {
  if (val === 'modern' || val === 'technical' || val === 'editorial') return val;
  return 'editorial';
}

function resolveMenuHref(
  item: SiteNavItem,
  activeLocale: 'en' | 'id',
): string {
  const raw =
    item.type === 'collection' && item.target
      ? `/admin/collections/${item.target}`
      : item.target || '/';
  return localizePublicHref(raw, activeLocale);
}

function localizePublicHref(href: string, activeLocale: 'en' | 'id'): string {
  if (activeLocale !== 'id') return href;
  if (!href.startsWith('/')) return href;
  if (
    href.startsWith('/admin') ||
    href.startsWith('/api') ||
    href === '/sitemap.xml' ||
    href === '/rss.xml' ||
    href.startsWith('/robots.txt')
  ) {
    return href;
  }
  const hashIdx = href.indexOf('#');
  const hash = hashIdx >= 0 ? href.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  if (beforeHash.includes('lang=')) return href;
  const sep = beforeHash.includes('?') ? '&' : '?';
  return `${beforeHash || '/'}${sep}lang=id${hash}`;
}

function toMobileItem(
  item: SiteNavItem,
  activeLocale: 'en' | 'id',
): MobileNavItem {
  return {
    id: item.id,
    label: item.label,
    href: resolveMenuHref(item, activeLocale),
    badge: item.badge ?? undefined,
    openInNewTab: Boolean(item.openInNewTab),
    children: item.children?.map((child) => ({
      id: child.id,
      label: child.label,
      href: resolveMenuHref(child, activeLocale),
      badge: child.badge ?? undefined,
      description: child.description ?? undefined,
      openInNewTab: Boolean(child.openInNewTab),
    })),
  };
}

function buildLocaleHref(currentPath: string, locale: 'en' | 'id'): string {
  const base = currentPath.startsWith('/') ? currentPath : `/${currentPath}`;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}lang=${locale}`;
}

function BrandMark({
  logoUrl,
  siteName,
  size = 'lg',
}: {
  logoUrl?: string | null;
  siteName: string;
  size?: 'lg' | 'sm';
}) {
  return (
    <>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={siteName}
          className={`${size === 'sm' ? 'h-6' : 'h-7'} w-auto max-w-[140px] object-contain`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`inline-block rounded-full bg-[var(--site-accent,#0f766e)] ${size === 'sm' ? 'h-2 w-2' : 'h-2.5 w-2.5'}`}
        />
      )}
      <span>{siteName}</span>
    </>
  );
}

export function SiteShell({
  settings,
  menuItems = [],
  activeLocale,
  currentPath,
  logoUrl,
  headerMode: rawHeaderMode,
  showFooter = true,
  isDraftPreview = false,
  draftStatus,
  draftLabel = 'page',
  editHref,
  editLabel = 'Edit Page',
  containerClassName = 'mx-auto max-w-6xl px-5 pb-20 pt-8 sm:px-8',
  children,
}: {
  settings: Record<string, unknown>;
  menuItems?: SiteNavItem[];
  activeLocale: 'en' | 'id';
  currentPath: string;
  logoUrl?: string | null;
  headerMode?: unknown;
  showFooter?: boolean;
  isDraftPreview?: boolean;
  draftStatus?: string;
  draftLabel?: string;
  editHref?: string | null;
  editLabel?: string;
  containerClassName?: string;
  children: ReactNode;
}) {
  const headerMode = normalizeHeaderMode(rawHeaderMode);
  const fontPairing = normalizeFontPairing(settings.fontPairing);
  const allowDarkMode = settings.allowDarkMode !== false;
  const themeVars = resolveSiteThemeVars(settings);
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const tagline =
    typeof settings.tagline === 'string' && settings.tagline.trim()
      ? settings.tagline.trim()
      : 'Database-agnostic, S3-ready headless CMS built with Next.js.';
  const footerText =
    typeof settings.footerText === 'string' && settings.footerText.trim()
      ? settings.footerText.trim()
      : activeLocale === 'id'
        ? 'Dibangun dengan rvcms — headless CMS agnostic database untuk Next.js.'
        : 'Built with rvcms — database-agnostic headless CMS for Next.js.';

  const rawCtaLabel =
    settings.headerCtaLabel === undefined
      ? activeLocale === 'id'
        ? 'Mulai Sekarang'
        : 'Get Started'
      : typeof settings.headerCtaLabel === 'string'
        ? settings.headerCtaLabel.trim()
        : '';
  const rawCtaUrl =
    settings.headerCtaUrl === undefined
      ? '/admin'
      : typeof settings.headerCtaUrl === 'string'
        ? settings.headerCtaUrl.trim()
        : '';

  const showHeaderCta =
    Boolean(rawCtaLabel && rawCtaUrl) &&
    !(editHref && rawCtaUrl === '/admin');

  const enHref = buildLocaleHref(currentPath, 'en');
  const idHref = buildLocaleHref(currentPath, 'id');
  const mobileItems = menuItems.map((item) => toMobileItem(item, activeLocale));

  const footerNavItems = menuItems.filter((item) => {
    const href = resolveMenuHref(item, activeLocale);
    return !href.startsWith('/admin');
  });

  const year = new Date().getFullYear();

  return (
    <div
      style={themeVars}
      data-font-pairing={fontPairing}
      className="rvcms-public flex min-h-screen flex-col bg-[var(--pub-canvas)] text-[var(--pub-ink)] transition-colors duration-200"
    >
      {isDraftPreview && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-[#1c1917] px-4 py-2 text-xs font-medium text-[#f5f5f4]">
          <span>
            Preview Mode — Viewing{' '}
            <strong className="uppercase text-[#fbbf24]">
              {draftStatus ?? 'draft'}
            </strong>{' '}
            {draftLabel}
          </span>
          <a
            href={`/api/cms/draft/disable?redirect=${encodeURIComponent(currentPath)}`}
            className="rounded border border-[#57534e] px-2.5 py-0.5 text-[#f5f5f4] transition hover:bg-[#292524]"
          >
            Exit Preview
          </a>
        </div>
      )}

      {Boolean(settings.showBanner) &&
        typeof settings.bannerText === 'string' &&
        settings.bannerText.trim() && (
          <div className="bg-[var(--site-accent,#0f766e)] px-6 py-2 text-center text-sm font-medium text-white">
            {settings.bannerText}
          </div>
        )}

      {headerMode === 'sticky' && (
        <header className="rvcms-sticky-header sticky top-0 z-40 border-b border-[var(--pub-border)] backdrop-blur-md">
          <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
            <div className="flex items-center gap-7">
              <Link
                href={`/?lang=${activeLocale}`}
                className="rvcms-display inline-flex shrink-0 items-center gap-2 text-2xl font-normal tracking-tight text-[var(--pub-ink)] transition hover:text-[var(--site-accent,#0f766e)]"
              >
                <BrandMark logoUrl={logoUrl} siteName={siteName} />
              </Link>

              {menuItems.length > 0 && (
                <nav
                  aria-label="Primary"
                  className="hidden items-center gap-5 text-sm font-medium text-[var(--pub-muted)] md:flex"
                >
                  {menuItems.map((item) => {
                    const href = resolveMenuHref(item, activeLocale);
                    const hasChildren =
                      Array.isArray(item.children) && item.children.length > 0;
                    const isExternal =
                      item.openInNewTab || /^https?:\/\//i.test(href);
                    const trigger = isExternal ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 transition hover:text-[var(--site-accent,#0f766e)]"
                      >
                        <span>{item.label}</span>
                        {item.badge && (
                          <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                            {item.badge}
                          </span>
                        )}
                      </a>
                    ) : (
                      <Link
                        href={href}
                        className="inline-flex items-center gap-1.5 transition hover:text-[var(--site-accent,#0f766e)]"
                      >
                        <span>{item.label}</span>
                        {item.badge && (
                          <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );

                    if (!hasChildren) return <div key={item.id}>{trigger}</div>;

                    return (
                      <div key={item.id} className="group relative">
                        <div className="inline-flex items-center gap-1">
                          {trigger}
                          <span aria-hidden="true" className="text-[10px] opacity-60">
                            ▾
                          </span>
                        </div>
                        <div className="invisible absolute left-0 top-full z-30 pt-2.5 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                          <div className="min-w-[220px] rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-1.5 shadow-lg">
                            {item.children!.map((child) => {
                              const childHref = resolveMenuHref(child, activeLocale);
                              const childInner = (
                                <>
                                  <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--pub-ink)]">
                                    <span>{child.label}</span>
                                    {child.badge && (
                                      <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                                        {child.badge}
                                      </span>
                                    )}
                                  </div>
                                  {child.description && (
                                    <p className="mt-0.5 text-xs font-normal text-[var(--pub-subtle)]">
                                      {child.description}
                                    </p>
                                  )}
                                </>
                              );
                              return child.openInNewTab ||
                                /^https?:\/\//i.test(childHref) ? (
                                <a
                                  key={child.id}
                                  href={childHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block rounded-lg px-3 py-2 transition hover:bg-[var(--pub-surface-hover)]"
                                >
                                  {childInner}
                                </a>
                              ) : (
                                <Link
                                  key={child.id}
                                  href={childHref}
                                  className="block rounded-lg px-3 py-2 transition hover:bg-[var(--pub-surface-hover)]"
                                >
                                  {childInner}
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </nav>
              )}
            </div>

            <div className="hidden items-center gap-2.5 md:flex">
              <SiteSearchTrigger activeLocale={activeLocale} />
              {allowDarkMode && <SiteThemeToggle activeLocale={activeLocale} />}

              <div className="inline-flex overflow-hidden rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] p-0.5 text-[11px] font-semibold">
                <Link
                  href={enHref}
                  className={`rounded-full px-2.5 py-1 transition ${
                    activeLocale === 'en'
                      ? 'bg-[var(--site-accent,#0f766e)] text-white'
                      : 'text-[var(--pub-muted)] hover:text-[var(--site-accent,#0f766e)]'
                  }`}
                >
                  EN
                </Link>
                <Link
                  href={idHref}
                  className={`rounded-full px-2.5 py-1 transition ${
                    activeLocale === 'id'
                      ? 'bg-[var(--site-accent,#0f766e)] text-white'
                      : 'text-[var(--pub-muted)] hover:text-[var(--site-accent,#0f766e)]'
                  }`}
                >
                  ID
                </Link>
              </div>

              {editHref && (
                <Link
                  href={editHref}
                  className="inline-flex items-center rounded-full border border-[var(--site-accent,#0f766e)]/30 bg-[var(--site-accent,#0f766e)]/10 px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--site-accent,#0f766e)] transition hover:bg-[var(--site-accent,#0f766e)] hover:text-white"
                >
                  {editLabel}
                </Link>
              )}

              {showHeaderCta && (
                <Link
                  href={rawCtaUrl}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pub-ink)] px-4 py-1.5 text-xs font-semibold text-[var(--pub-canvas)] transition hover:bg-[var(--site-accent,#0f766e)] hover:text-white"
                >
                  <span>{rawCtaLabel}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2 md:hidden">
              <SiteSearchTrigger activeLocale={activeLocale} compact />
              <SiteNavMobile
                items={mobileItems}
                activeLocale={activeLocale}
                enHref={enHref}
                idHref={idHref}
                ctaLabel={showHeaderCta ? rawCtaLabel : undefined}
                ctaUrl={showHeaderCta ? rawCtaUrl : undefined}
                editHref={editHref}
                editLabel={editLabel}
                allowDarkMode={allowDarkMode}
              />
            </div>
          </div>
        </header>
      )}

      {headerMode === 'minimal' && (
        <header className="border-b border-[var(--pub-border)]">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
            <Link
              href={`/?lang=${activeLocale}`}
              className="rvcms-display inline-flex items-center gap-2 text-xl font-normal tracking-tight text-[var(--pub-ink)] transition hover:text-[var(--site-accent,#0f766e)]"
            >
              <BrandMark logoUrl={logoUrl} siteName={siteName} size="sm" />
            </Link>
            <div className="flex items-center gap-2.5">
              <SiteSearchTrigger activeLocale={activeLocale} compact />
              {allowDarkMode && <SiteThemeToggle activeLocale={activeLocale} />}
              <div className="inline-flex overflow-hidden rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] p-0.5 text-[11px] font-semibold">
                <Link
                  href={enHref}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    activeLocale === 'en'
                      ? 'bg-[var(--site-accent,#0f766e)] text-white'
                      : 'text-[var(--pub-muted)]'
                  }`}
                >
                  EN
                </Link>
                <Link
                  href={idHref}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    activeLocale === 'id'
                      ? 'bg-[var(--site-accent,#0f766e)] text-white'
                      : 'text-[var(--pub-muted)]'
                  }`}
                >
                  ID
                </Link>
              </div>
              {editHref && (
                <Link
                  href={editHref}
                  className="inline-flex items-center rounded-full border border-[var(--site-accent,#0f766e)]/30 bg-[var(--site-accent,#0f766e)]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--site-accent,#0f766e)] transition hover:bg-[var(--site-accent,#0f766e)] hover:text-white"
                >
                  {editLabel}
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      {headerMode === 'hidden' && editHref && (
        <Link
          href={editHref}
          className="fixed right-4 top-4 z-50 inline-flex items-center rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--site-accent,#0f766e)] shadow-md backdrop-blur-sm transition hover:bg-[var(--site-accent,#0f766e)] hover:text-white"
        >
          {editLabel}
        </Link>
      )}

      <main className="flex-1">
        <AnalyticsTracker
          path={currentPath}
          locale={activeLocale}
          disabled={isDraftPreview}
        />
        <VisualEditingBridge
          accentColor={safeHex(settings.primaryColor, '#0f766e')}
        />
        <div className={containerClassName}>{children}</div>
      </main>

      {showFooter && (
        <footer className="mt-auto border-t border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
          <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
            <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
              <div className="space-y-3">
                <Link
                  href={`/?lang=${activeLocale}`}
                  className="rvcms-display inline-flex items-center gap-2 text-2xl font-normal tracking-tight text-[var(--pub-ink)]"
                >
                  <BrandMark logoUrl={logoUrl} siteName={siteName} />
                </Link>
                <p className="max-w-sm text-sm leading-relaxed text-[var(--pub-muted)]">
                  {tagline}
                </p>
              </div>

              <div>
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--pub-subtle)]">
                  {activeLocale === 'id' ? 'Navigasi' : 'Navigation'}
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-[var(--pub-muted)]">
                  {footerNavItems.length > 0 ? (
                    footerNavItems.map((item) => {
                      const href = resolveMenuHref(item, activeLocale);
                      const isExt =
                        item.openInNewTab || /^https?:\/\//i.test(href);
                      return (
                        <li key={item.id}>
                          {isExt ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="transition hover:text-[var(--site-accent,#0f766e)]"
                            >
                              {item.label}
                            </a>
                          ) : (
                            <Link
                              href={href}
                              className="transition hover:text-[var(--site-accent,#0f766e)]"
                            >
                              {item.label}
                            </Link>
                          )}
                        </li>
                      );
                    })
                  ) : (
                    <li>
                      <Link
                        href={`/?lang=${activeLocale}`}
                        className="transition hover:text-[var(--site-accent,#0f766e)]"
                      >
                        {activeLocale === 'id' ? 'Beranda' : 'Home'}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>

              <div>
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--pub-subtle)]">
                  {activeLocale === 'id' ? 'Sumber Daya' : 'Resources'}
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-[var(--pub-muted)]">
                  <li>
                    <Link
                      href={localizePublicHref('/posts', activeLocale)}
                      className="transition hover:text-[var(--site-accent,#0f766e)]"
                    >
                      {activeLocale === 'id' ? 'Blog & Artikel' : 'Blog & Articles'}
                    </Link>
                  </li>
                  <li>
                    <a
                      href="/sitemap.xml"
                      className="transition hover:text-[var(--site-accent,#0f766e)]"
                    >
                      Sitemap XML
                    </a>
                  </li>
                  <li>
                    <a
                      href="/rss.xml"
                      className="transition hover:text-[var(--site-accent,#0f766e)]"
                    >
                      RSS Feed
                    </a>
                  </li>
                  <li>
                    <Link
                      href="/admin"
                      className="transition hover:text-[var(--site-accent,#0f766e)]"
                    >
                      Admin Studio
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pub-border)] pt-6 text-xs text-[var(--pub-subtle)]">
              <span>{footerText}</span>
              <span className="font-mono">
                © {year} {siteName}
              </span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
