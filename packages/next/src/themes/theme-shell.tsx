import type { ResolvedSiteTheme } from '@rvcms/core';
import type { ReactNode } from 'react';
import { VisualEditingBridge } from '../visual-editing/index.js';
import { RVCMSColorModeToggle, RVCMSThemePreviewBanner } from './client.js';
import { getThemeHtmlProps, safeThemeHref, safeThemeMediaUrl } from './resolve.js';

export interface RVCMSThemeNavLink {
  label: string;
  href: string;
}

export interface RVCMSThemeShellProps {
  theme: ResolvedSiteTheme;
  siteName: string;
  tagline?: string;
  logoUrl?: string | null;
  navLinks?: RVCMSThemeNavLink[];
  headerCtaLabel?: string;
  headerCtaUrl?: string;
  footerText?: string;
  headerSlot?: ReactNode;
  showColorModeToggle?: boolean;
  enableVisualEditing?: boolean;
  children: ReactNode;
}

export function RVCMSThemeShell({
  theme,
  siteName,
  tagline,
  logoUrl,
  navLinks = [],
  headerCtaLabel,
  headerCtaUrl,
  footerText,
  headerSlot,
  showColorModeToggle = true,
  enableVisualEditing = true,
  children,
}: RVCMSThemeShellProps) {
  const safeLogo = logoUrl ? safeThemeMediaUrl(logoUrl) : null;
  const announcement =
    typeof theme.customValues.announcementBar === 'string' &&
    theme.customValues.announcementBar.trim()
      ? theme.customValues.announcementBar.trim()
      : null;
  const htmlProps = getThemeHtmlProps(theme);

  return (
    <div className="rv-theme-root" {...htmlProps}>
      {announcement ? (
        <div className="rv-announcement-bar" role="note">
          {announcement}
        </div>
      ) : null}

      <header className="rv-sticky-header">
        <div className="rv-header-inner">
          <a href="/" className="rv-brand">
            {safeLogo ? (
              <img src={safeLogo} alt={siteName} className="rv-brand-logo" />
            ) : (
              <span className="rv-brand-dot" aria-hidden="true" />
            )}
            <span>{siteName}</span>
          </a>

          {navLinks.length > 0 ? (
            <nav className="rv-nav" aria-label="Primary navigation">
              {navLinks.map((item, i) => (
                <a
                  key={`${item.href}-${i}`}
                  href={safeThemeHref(item.href)}
                  className="rv-nav-link"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          ) : null}

          <div className="rv-header-actions">
            {showColorModeToggle ? (
              <RVCMSColorModeToggle defaultMode={theme.layout.colorMode} />
            ) : null}
            {headerSlot}
            {headerCtaLabel && headerCtaUrl ? (
              <a href={safeThemeHref(headerCtaUrl)} className="rv-btn">
                {headerCtaLabel}
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main className="rv-main">{children}</main>

      <footer className="rv-footer">
        <div className="rv-footer-inner">
          <div className="rv-footer-brand-col">
            <a href="/" className="rv-brand rv-brand-footer">
              {safeLogo ? (
                <img src={safeLogo} alt={siteName} className="rv-brand-logo" />
              ) : (
                <span className="rv-brand-dot" aria-hidden="true" />
              )}
              <span>{siteName}</span>
            </a>
            {tagline && theme.layout.footerStyle === 'columns' ? (
              <p className="rv-footer-tagline">{tagline}</p>
            ) : null}
          </div>

          {theme.layout.footerStyle === 'columns' && navLinks.length > 0 ? (
            <div className="rv-footer-links">
              {navLinks.map((item, i) => (
                <a
                  key={`${item.href}-${i}`}
                  href={safeThemeHref(item.href)}
                  className="rv-footer-link"
                >
                  {item.label}
                </a>
              ))}
            </div>
          ) : null}

          <p className="rv-footer-note">
            {footerText ??
              'Built with rvcms — database-agnostic headless CMS for Next.js.'}
          </p>
        </div>
      </footer>

      {enableVisualEditing ? (
        <VisualEditingBridge accentColor={theme.tokens.accent} />
      ) : null}

      {theme.isPreview ? (
        <RVCMSThemePreviewBanner themeName={theme.name} themeId={theme.id} />
      ) : null}
    </div>
  );
}
