import type { ResolvedSiteTheme } from '@rvcms/core';
import { getThemeHtmlProps, safeThemeHref, safeThemeMediaUrl } from '@rvcms/next/themes';
import { RVCMSThemePreviewBanner } from '@rvcms/next/themes/client';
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

export function resolveSiteThemeVars(): CSSProperties {
  return {
    '--site-accent': '#0f766e',
    '--site-bg': '#f6f1e9',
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
  const safe = safeThemeHref(href);
  if (activeLocale !== 'id') return safe;
  if (!safe.startsWith('/')) return safe;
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
  const safeLogo = logoUrl ? safeThemeMediaUrl(logoUrl) : null;
  return (
    <>
      {safeLogo ? (
        <img
          src={safeLogo}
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
  siteTheme,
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
  siteTheme?: ResolvedSiteTheme;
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
  const allowDarkMode = settings.allowDarkMode !== false;
  const colorModeDefault = siteTheme?.layout.colorMode ?? 'auto';
  const themeVars = resolveSiteThemeVars();
  const themeProps = siteTheme ? getThemeHtmlProps(siteTheme) : null;
  const mergedVars: CSSProperties = themeProps ? themeProps.style : themeVars;
  const announcementBar =
    siteTheme &&
    typeof siteTheme.customValues.announcementBar === 'string' &&
    siteTheme.customValues.announcementBar.trim()
      ? siteTheme.customValues.announcementBar.trim()
      : null;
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
      style={mergedVars}
      data-font-pairing={siteTheme?.layout.fontPairing ?? 'editorial'}
      {...(themeProps
        ? {
            'data-rvcms-theme': themeProps['data-rvcms-theme'],
            'data-rv-color-mode': themeProps['data-rv-color-mode'],
            'data-rv-font': themeProps['data-rv-font'],
            'data-rv-header': themeProps['data-rv-header'],
            'data-rv-hero': themeProps['data-rv-hero'],
            'data-rv-card': themeProps['data-rv-card'],
            'data-rv-footer': themeProps['data-rv-footer'],
            'data-rv-section-layout': themeProps['data-rv-section-layout'],
            ...(themeProps['data-rv-uppercase-cta']
              ? { 'data-rv-uppercase-cta': themeProps['data-rv-uppercase-cta'] }
              : {}),
            ...(themeProps['data-rv-grid-overlay']
              ? { 'data-rv-grid-overlay': themeProps['data-rv-grid-overlay'] }
              : {}),
          }
        : {})}
      className="rvcms-public flex min-h-screen flex-col bg-[var(--pub-canvas)] text-[var(--pub-ink)] transition-colors duration-200"
    >
      {announcementBar && (
        <div
          role="note"
          className="bg-[var(--site-accent,#0f766e)] px-4 py-1.5 text-center text-xs font-semibold tracking-wide text-white"
        >
          {announcementBar}
        </div>
      )}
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

      {headerMode === 'sticky' && siteTheme?.layout.headerStyle === 'floating' && (
        <div className="sticky top-3 z-40 px-4">
          <header className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)]/85 px-5 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <Link
              href={`/?lang=${activeLocale}`}
              className="rvcms-display inline-flex shrink-0 items-center gap-2 text-lg font-semibold tracking-tight text-[var(--pub-ink)]"
            >
              <BrandMark logoUrl={logoUrl} siteName={siteName} size="sm" />
            </Link>
            {menuItems.length > 0 && (
              <nav aria-label="Primary" className="hidden items-center gap-5 text-sm font-medium text-[var(--pub-muted)] md:flex">
                {menuItems.map((item) => {
                  const href = resolveMenuHref(item, activeLocale);
                  return (
                    <Link key={item.id} href={href} className="transition hover:text-[var(--site-accent,#0f766e)]">
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-full border border-[var(--pub-border)] bg-[var(--pub-canvas)]/70 p-0.5 font-mono text-[10px]">
                <Link href={enHref} className={`rounded-full px-2 py-0.5 ${activeLocale === 'en' ? 'bg-[var(--site-accent,#0f766e)] text-white' : 'text-[var(--pub-muted)]'}`}>EN</Link>
                <Link href={idHref} className={`rounded-full px-2 py-0.5 ${activeLocale === 'id' ? 'bg-[var(--site-accent,#0f766e)] text-white' : 'text-[var(--pub-muted)]'}`}>ID</Link>
              </div>
              {showHeaderCta && (
                <Link href={localizePublicHref(rawCtaUrl, activeLocale)} className="inline-flex items-center rounded-full bg-[var(--site-accent,#0f766e)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90">
                  {rawCtaLabel}
                </Link>
              )}
              {editHref && (
                <Link href={editHref} className="inline-flex items-center rounded-full border border-[var(--pub-border)] px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[var(--site-accent,#0f766e)]">
                  {editLabel}
                </Link>
              )}
            </div>
          </header>
        </div>
      )}

      {headerMode === 'sticky' && siteTheme?.layout.headerStyle === 'centered' && (
        <header className="sticky top-0 z-40 border-b border-[var(--pub-border)] bg-[var(--pub-surface)]/95 backdrop-blur-md">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="grid h-16 grid-cols-3 items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-[var(--pub-border)] p-0.5 font-mono text-[10px]">
                  <Link href={enHref} className={`rounded-full px-2 py-0.5 ${activeLocale === 'en' ? 'bg-[var(--site-accent,#0f766e)] text-white' : 'text-[var(--pub-muted)]'}`}>EN</Link>
                  <Link href={idHref} className={`rounded-full px-2 py-0.5 ${activeLocale === 'id' ? 'bg-[var(--site-accent,#0f766e)] text-white' : 'text-[var(--pub-muted)]'}`}>ID</Link>
                </div>
              </div>
              <Link
                href={`/?lang=${activeLocale}`}
                className="rvcms-display justify-self-center inline-flex items-center gap-2 text-2xl font-normal tracking-wide text-[var(--pub-ink)]"
              >
                <BrandMark logoUrl={logoUrl} siteName={siteName} />
              </Link>
              <div className="flex items-center justify-end gap-2">
                <SiteSearchTrigger activeLocale={activeLocale} />
                {showHeaderCta && (
                  <Link href={localizePublicHref(rawCtaUrl, activeLocale)} className="hidden sm:inline-flex items-center bg-[var(--site-accent,#0f766e)] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition hover:opacity-90">
                    {rawCtaLabel}
                  </Link>
                )}
              </div>
            </div>
            {menuItems.length > 0 && (
              <nav aria-label="Primary" className="hidden items-center justify-center gap-7 border-t border-[var(--pub-border)]/70 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--pub-muted)] md:flex">
                {menuItems.map((item) => (
                  <Link key={item.id} href={resolveMenuHref(item, activeLocale)} className="transition hover:text-[var(--site-accent,#0f766e)]">
                    {item.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        </header>
      )}

      {headerMode === 'sticky' && siteTheme?.layout.headerStyle === 'swiss-bar' && (
        <header className="sticky top-0 z-40 border-b-2 border-[var(--pub-border)] bg-[var(--pub-surface)]">
          <div className="mx-auto flex h-14 max-w-6xl items-stretch justify-between px-0">
            <Link
              href={`/?lang=${activeLocale}`}
              className="rvcms-display inline-flex shrink-0 items-center gap-2 border-r-2 border-[var(--pub-border)] px-5 font-mono text-sm font-bold uppercase tracking-wider text-[var(--pub-ink)]"
            >
              <BrandMark logoUrl={logoUrl} siteName={siteName} size="sm" />
            </Link>
            {menuItems.length > 0 && (
              <nav aria-label="Primary" className="hidden flex-1 items-stretch divide-x divide-[var(--pub-border)] md:flex">
                {menuItems.map((item) => (
                  <Link key={item.id} href={resolveMenuHref(item, activeLocale)} className="inline-flex items-center px-4 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--pub-ink)] transition hover:bg-[var(--site-accent)] hover:text-white">
                    {item.label}
                  </Link>
                ))}
              </nav>
            )}
            <div className="flex items-stretch">
              <div className="hidden items-center border-l border-[var(--pub-border)] px-3 font-mono text-[10px] font-bold sm:flex gap-1">
                <Link href={enHref} className={activeLocale === 'en' ? 'text-[var(--site-accent)]' : 'text-[var(--pub-muted)]'}>EN</Link>
                <span>/</span>
                <Link href={idHref} className={activeLocale === 'id' ? 'text-[var(--site-accent)]' : 'text-[var(--pub-muted)]'}>ID</Link>
              </div>
              {showHeaderCta && (
                <Link href={localizePublicHref(rawCtaUrl, activeLocale)} className="inline-flex items-center bg-[var(--site-accent)] px-5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white transition hover:opacity-90">
                  {rawCtaLabel}
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      {headerMode === 'sticky' && siteTheme?.layout.headerStyle === 'minimal' && (
        <header className="border-b border-[var(--pub-border)]/70">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-5">
            <Link
              href={`/?lang=${activeLocale}`}
              className="rvcms-display inline-flex shrink-0 items-center gap-2 text-xl font-normal text-[var(--pub-ink)]"
            >
              <BrandMark logoUrl={logoUrl} siteName={siteName} size="sm" />
            </Link>
            <div className="flex items-center gap-4 text-xs font-medium text-[var(--pub-muted)]">
              {menuItems.slice(0, 3).map((item) => (
                <Link key={item.id} href={resolveMenuHref(item, activeLocale)} className="hidden hover:text-[var(--site-accent)] sm:inline">
                  {item.label}
                </Link>
              ))}
              <Link href={activeLocale === 'en' ? idHref : enHref} className="font-mono uppercase hover:text-[var(--site-accent)]">
                {activeLocale === 'en' ? 'ID' : 'EN'}
              </Link>
              {editHref && (
                <Link href={editHref} className="font-mono text-[var(--site-accent)] underline">
                  {editLabel}
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      {headerMode === 'sticky' && (!siteTheme || siteTheme.layout.headerStyle === 'sticky') && (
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
              {allowDarkMode && (
                <SiteThemeToggle
                  activeLocale={activeLocale}
                  defaultMode={colorModeDefault}
                />
              )}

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
                  href={safeThemeHref(rawCtaUrl)}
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
                ctaUrl={showHeaderCta ? safeThemeHref(rawCtaUrl) : undefined}
                editHref={editHref}
                editLabel={editLabel}
                allowDarkMode={allowDarkMode}
                defaultColorMode={colorModeDefault}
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
              {allowDarkMode && (
                <SiteThemeToggle
                  activeLocale={activeLocale}
                  defaultMode={colorModeDefault}
                />
              )}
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
          accentColor={safeHex(siteTheme?.tokens.accent, '#0f766e')}
        />
        <div
          className={
            siteTheme?.layout.sectionLayout === 'single-column'
              ? 'mx-auto max-w-3xl px-5 pb-20 pt-8 sm:px-6'
              : containerClassName
          }
        >
          {children}
        </div>
      </main>

      {showFooter && (
        <footer
          className={`mt-auto ${
            siteTheme?.id === 'clean-corporate'
              ? 'border-t border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]'
              : siteTheme?.layout.sectionLayout === 'swiss-grid'
                ? 'border-t-2 border-[var(--pub-border)] bg-[var(--pub-surface)]'
                : 'border-t border-[var(--pub-border)] bg-[var(--pub-surface-alt)]'
          }`}
        >
          <div
            className={`mx-auto px-5 py-12 sm:px-8 ${
              siteTheme?.layout.sectionLayout === 'single-column'
                ? 'max-w-3xl text-center'
                : 'max-w-6xl'
            }`}
          >
            <div
              className={
                siteTheme?.layout.sectionLayout === 'single-column'
                  ? 'flex flex-col items-center gap-4'
                  : 'grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]'
              }
            >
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
      {siteTheme?.isPreview ? (
        <RVCMSThemePreviewBanner
          themeName={siteTheme.name}
          themeId={siteTheme.id}
        />
      ) : null}
    </div>
  );
}
