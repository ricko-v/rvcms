import type { ResolvedSiteTheme } from '@rvcms/core';
import type { ReactNode } from 'react';
import { VisualEditingBridge } from '../visual-editing/index.js';
import { RVCMSColorModeToggle, RVCMSThemePreviewBanner } from './client.js';
import {
  buildWhatsAppUrl,
  getThemeHtmlProps,
  safeThemeHref,
  safeThemeMediaUrl,
  sanitizeSocialLinks,
  type ResolvedSocialLink,
  type RVCMSThemeSocialLinks,
} from './resolve.js';

export interface RVCMSThemeNavLink {
  label: string;
  href: string;
  openInNewTab?: boolean;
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
  whatsappNumber?: string | null;
  whatsappMessage?: string | null;
  socialLinks?: RVCMSThemeSocialLinks | null;
  enableVisualEditing?: boolean;
  children: ReactNode;
}

function renderSocialIcon(kind: ResolvedSocialLink['kind']): ReactNode {
  switch (kind) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 3v11.5a3.5 3.5 0 1 1-2.5-3.35" />
          <path d="M14 6.5c1.3 1.7 3 2.5 5 2.5" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10v6M8 7.5v.01M12 16v-3.5a2 2 0 0 1 4 0V16M12 10v6" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
          <path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 4l16 16M20 4 4 20" />
        </svg>
      );
    case 'email':
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
  }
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
  whatsappNumber,
  whatsappMessage,
  socialLinks,
  enableVisualEditing = true,
  children,
}: RVCMSThemeShellProps) {
  const safeLogo = logoUrl ? safeThemeMediaUrl(logoUrl) : null;
  const whatsappHref = buildWhatsAppUrl(whatsappNumber, whatsappMessage);
  const resolvedSocials = sanitizeSocialLinks(socialLinks);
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
                  target={item.openInNewTab ? '_blank' : undefined}
                  rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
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
                  target={item.openInNewTab ? '_blank' : undefined}
                  rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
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

          {resolvedSocials.length > 0 ? (
            <div className="rv-footer-socials" aria-label="Social links">
              {resolvedSocials.map((item) => {
                const isExternal = item.href.startsWith('http');
                return (
                  <a
                    key={item.kind}
                    href={item.href}
                    className="rv-social-link"
                    aria-label={item.label}
                    title={item.label}
                    target={isExternal ? '_blank' : undefined}
                    rel={isExternal ? 'noopener noreferrer' : undefined}
                  >
                    {renderSocialIcon(item.kind)}
                  </a>
                );
              })}
            </div>
          ) : null}
        </div>
      </footer>

      {whatsappHref ? (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat via WhatsApp"
          title="Chat via WhatsApp"
          className="rv-whatsapp-fab"
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12.04 2a9.9 9.9 0 0 0-8.46 15.08L2 22l5.06-1.52A9.9 9.9 0 1 0 12.04 2Zm0 18.08a8.18 8.18 0 0 1-4.18-1.15l-.3-.18-3.1.93.95-3.02-.2-.31a8.19 8.19 0 1 1 6.83 3.73Zm4.49-6.13c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.78.97-.15.16-.29.18-.54.06a6.73 6.73 0 0 1-1.98-1.22 7.45 7.45 0 0 1-1.37-1.7c-.14-.25-.02-.38.1-.5.11-.11.25-.29.37-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.66.3-.22.25-.86.85-.86 2.06 0 1.22.88 2.4 1 2.56.13.17 1.74 2.66 4.22 3.73.59.25 1.05.4 1.4.52.6.19 1.13.16 1.56.1.48-.07 1.46-.6 1.66-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.16-.47-.29Z" />
          </svg>
        </a>
      ) : null}

      {enableVisualEditing ? (
        <VisualEditingBridge accentColor={theme.tokens.accent} />
      ) : null}

      {theme.isPreview ? (
        <RVCMSThemePreviewBanner themeName={theme.name} themeId={theme.id} />
      ) : null}
    </div>
  );
}
