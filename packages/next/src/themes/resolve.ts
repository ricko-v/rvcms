import {
  getSiteThemeDarkTokens,
  getSiteThemeLightTokens,
  type MenuItemNode,
  type RequestContext,
  type ResolvedSiteTheme,
  type RVCMS,
} from '@rvcms/core';
import type { CSSProperties } from 'react';
import { extractCredentials } from '../api/cookies.js';

export const SITE_THEME_PREVIEW_QUERY_PARAM = 'rvcms_theme';
export const SITE_THEME_DRAFT_QUERY_PARAM = 'rvcms_theme_draft';
const MAX_DRAFT_THEME_PARAM_LEN = 4096;

export function safeThemeHref(raw: unknown): string {
  if (typeof raw !== 'string') return '#';
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  if (
    (trimmed.startsWith('/') &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/\\')) ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:')
  ) {
    return trimmed;
  }
  return '#';
}

export function safeThemeMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

export function extractPreviewThemeParam(
  searchParams?:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | null,
): string | undefined {
  if (!searchParams) return undefined;
  let value: string | undefined;
  if (searchParams instanceof URLSearchParams) {
    value = searchParams.get(SITE_THEME_PREVIEW_QUERY_PARAM) ?? undefined;
  } else {
    const raw = searchParams[SITE_THEME_PREVIEW_QUERY_PARAM];
    value = Array.isArray(raw) ? raw[0] : raw;
  }
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function extractDraftThemeParam(
  searchParams?:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | null,
): Record<string, unknown> | undefined {
  if (!searchParams) return undefined;
  let value: string | undefined;
  if (searchParams instanceof URLSearchParams) {
    value = searchParams.get(SITE_THEME_DRAFT_QUERY_PARAM) ?? undefined;
  } else {
    const raw = searchParams[SITE_THEME_DRAFT_QUERY_PARAM];
    value = Array.isArray(raw) ? raw[0] : raw;
  }
  const trimmed = value?.trim();
  if (!trimmed || trimmed.length > MAX_DRAFT_THEME_PARAM_LEN) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export interface ResolveSiteThemeForRequestOptions {
  searchParams?:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | null;
  cookieHeader?: string | null;
  authorizationHeader?: string | null;
  request?: Request;
  /**
   * Optional per-page theme ID override (e.g. from a page document's `themeOverride` field).
   * Takes precedence over the global active theme, while authenticated admin/editor
   * `?rvcms_theme=` previews still win for testing.
   */
  pageThemeOverride?: string | null;
}

/**
 * Resolves the active public site theme from the database.
 * Precedence:
 * 1. Authenticated admin/editor `?rvcms_theme=<id>` preview (`isPreview: true`)
 * 2. Optional `pageThemeOverride` from the current page document (`isPreview: false`)
 * 3. Active site theme stored in `__rvcms_site_theme` (`isPreview: false`)
 */
export async function resolveSiteThemeForRequest(
  cms: RVCMS,
  options?: ResolveSiteThemeForRequestOptions,
): Promise<ResolvedSiteTheme> {
  let requestedPreview = extractPreviewThemeParam(options?.searchParams);
  if (!requestedPreview && options?.request) {
    try {
      const url = new URL(options.request.url);
      requestedPreview = extractPreviewThemeParam(url.searchParams);
    } catch {
      requestedPreview = undefined;
    }
  }

  if (requestedPreview) {
    const headers = new Headers();
    if (options?.request) {
      const reqCookie = options.request.headers.get('cookie');
      const reqAuth = options.request.headers.get('authorization');
      if (reqCookie) headers.set('cookie', reqCookie);
      if (reqAuth) headers.set('authorization', reqAuth);
    }
    if (options?.cookieHeader) {
      headers.set('cookie', options.cookieHeader);
    }
    if (options?.authorizationHeader) {
      headers.set('authorization', options.authorizationHeader);
    }

    if (headers.has('cookie') || headers.has('authorization')) {
      const probeReq = new Request('http://localhost/', { headers });
      const credentials = extractCredentials(
        probeReq,
        cms.config.auth.cookieName,
      );
      const reqCtx = await cms.auth.resolveRequestContext(credentials);
      if (
        reqCtx.user &&
        (reqCtx.user.role === 'admin' || reqCtx.user.role === 'editor')
      ) {
        let draftCustomization = extractDraftThemeParam(options?.searchParams);
        if (!draftCustomization && options?.request) {
          try {
            const url = new URL(options.request.url);
            draftCustomization = extractDraftThemeParam(url.searchParams);
          } catch {
            draftCustomization = undefined;
          }
        }
        return cms.getResolvedSiteTheme(requestedPreview, {
          isPreview: true,
          ...(draftCustomization ? { draftCustomization } : {}),
        });
      }
    }
  }

  const pageOverride =
    typeof options?.pageThemeOverride === 'string' &&
    options.pageThemeOverride.trim()
      ? options.pageThemeOverride.trim()
      : undefined;
  if (pageOverride) {
    return cms.getResolvedSiteTheme(pageOverride, { isPreview: false });
  }

  return cms.getResolvedSiteTheme();
}

export interface ThemeHtmlProps {
  'data-rvcms-theme': string;
  'data-rv-color-mode': string;
  'data-rv-font': string;
  'data-rv-header': string;
  'data-rv-hero': string;
  'data-rv-card': string;
  'data-rv-footer': string;
  'data-rv-section-layout': string;
  'data-rv-uppercase-cta'?: 'true';
  'data-rv-grid-overlay'?: 'true';
  style: CSSProperties;
}

const READING_WIDTH_MAP: Record<string, number> = {
  narrow: 640,
  comfortable: 760,
  wide: 920,
};

export function getThemeHtmlProps(theme: ResolvedSiteTheme): ThemeHtmlProps {
  let effectiveMaxWidth = theme.tokens.maxWidth;
  if (
    typeof theme.customValues.readingWidth === 'string' &&
    READING_WIDTH_MAP[theme.customValues.readingWidth]
  ) {
    effectiveMaxWidth = READING_WIDTH_MAP[theme.customValues.readingWidth]!;
  }

  const lightTokens = getSiteThemeLightTokens(theme);
  const darkTokens = getSiteThemeDarkTokens(theme);
  const colorScheme =
    theme.layout.colorMode === 'dark'
      ? 'dark'
      : theme.layout.colorMode === 'light'
        ? 'light'
        : 'light dark';

  const style = {
    colorScheme,
    '--rv-canvas': theme.tokens.canvas,
    '--rv-surface': theme.tokens.surface,
    '--rv-surface-alt': theme.tokens.surfaceAlt,
    '--rv-ink': theme.tokens.ink,
    '--rv-muted': theme.tokens.muted,
    '--rv-subtle': theme.tokens.subtle,
    '--rv-border': theme.tokens.border,
    '--rv-accent': theme.tokens.accent,
    '--rv-accent-ink': theme.tokens.accentInk,
    '--rv-radius': `${theme.tokens.radius}px`,
    '--rv-max-width': `${effectiveMaxWidth}px`,
    '--rv-light-canvas': lightTokens.canvas,
    '--rv-light-surface': lightTokens.surface,
    '--rv-light-surface-alt': lightTokens.surfaceAlt,
    '--rv-light-ink': lightTokens.ink,
    '--rv-light-muted': lightTokens.muted,
    '--rv-light-subtle': lightTokens.subtle,
    '--rv-light-border': lightTokens.border,
    '--rv-dark-canvas': darkTokens.canvas,
    '--rv-dark-surface': darkTokens.surface,
    '--rv-dark-surface-alt': darkTokens.surfaceAlt,
    '--rv-dark-ink': darkTokens.ink,
    '--rv-dark-muted': darkTokens.muted,
    '--rv-dark-subtle': darkTokens.subtle,
    '--rv-dark-border': darkTokens.border,
    // Backwards-compatible aliases
    '--bg': theme.tokens.canvas,
    '--site-bg': theme.tokens.canvas,
    '--accent': theme.tokens.accent,
    '--site-accent': theme.tokens.accent,
  } as CSSProperties;

  return {
    'data-rvcms-theme': theme.id,
    'data-rv-color-mode': theme.layout.colorMode,
    'data-rv-font': theme.layout.fontPairing,
    'data-rv-header': theme.layout.headerStyle,
    'data-rv-hero': theme.layout.heroStyle,
    'data-rv-card': theme.layout.cardStyle,
    'data-rv-footer': theme.layout.footerStyle,
    'data-rv-section-layout': theme.layout.sectionLayout ?? 'classic-grid',
    ...(theme.customValues.uppercaseButtons === true
      ? { 'data-rv-uppercase-cta': 'true' as const }
      : {}),
    ...(theme.customValues.gridOverlay === true
      ? { 'data-rv-grid-overlay': 'true' as const }
      : {}),
    style,
  };
}

export interface RVCMSThemeSocialLinks {
  instagram?: string | null;
  tiktok?: string | null;
  linkedin?: string | null;
  youtube?: string | null;
  x?: string | null;
  email?: string | null;
}

export interface ResolvedSocialLink {
  kind: keyof RVCMSThemeSocialLinks;
  label: string;
  href: string;
}

const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const META_PIXEL_ID_RE = /^\d{8,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeWhatsAppNumber(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 15) {
    digits = `62${digits.slice(1)}`;
  }
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

export function buildWhatsAppUrl(
  number: unknown,
  message?: unknown,
): string | null {
  const digits = sanitizeWhatsAppNumber(number);
  if (!digits) return null;
  const text =
    typeof message === 'string' ? message.trim().slice(0, 500) : '';
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
}

export function sanitizeGaMeasurementId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  return GA_ID_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeMetaPixelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return META_PIXEL_ID_RE.test(trimmed) ? trimmed : null;
}

function normalizeSocialHref(
  kind: keyof RVCMSThemeSocialLinks,
  raw: string,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (kind === 'email') {
    if (trimmed.startsWith('mailto:')) {
      const safe = safeThemeHref(trimmed);
      return safe === '#' ? null : safe;
    }
    return EMAIL_RE.test(trimmed) ? `mailto:${trimmed}` : null;
  }
  if (trimmed.startsWith('@')) {
    const handle = trimmed.slice(1).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!handle) return null;
    if (kind === 'instagram') return `https://instagram.com/${handle}`;
    if (kind === 'tiktok') return `https://tiktok.com/@${handle}`;
    if (kind === 'x') return `https://x.com/${handle}`;
    return null;
  }
  const safe = safeThemeHref(trimmed);
  return safe === '#' ? null : safe;
}

const SOCIAL_LABELS: Record<keyof RVCMSThemeSocialLinks, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  x: 'X',
  email: 'Email',
};

export interface ResolveSiteNavLinksOptions {
  menuSlug?: string;
  req?: RequestContext;
}

function flattenMenuNodesToNavLinks(
  nodes: MenuItemNode[],
  out: Array<{ label: string; href: string; openInNewTab?: boolean }>,
): void {
  for (const item of nodes) {
    if (item.type === 'group') {
      if (Array.isArray(item.children) && item.children.length > 0) {
        flattenMenuNodesToNavLinks(item.children, out);
      }
      continue;
    }
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label) continue;
    let rawHref = '/';
    if (item.type === 'collection' && item.target) {
      rawHref =
        item.target === 'posts'
          ? '/posts'
          : item.target === 'pages'
            ? '/'
            : `/${item.target}`;
    } else if (typeof item.target === 'string' && item.target.trim()) {
      rawHref = item.target.trim();
    }
    out.push({
      label,
      href: safeThemeHref(rawHref),
      ...(item.openInNewTab ? { openInNewTab: true } : {}),
    });
    if (Array.isArray(item.children) && item.children.length > 0) {
      flattenMenuNodesToNavLinks(item.children, out);
    }
  }
}

export async function resolveSiteNavLinks(
  cms: RVCMS,
  options?: ResolveSiteNavLinksOptions,
): Promise<Array<{ label: string; href: string; openInNewTab?: boolean }>> {
  const menus = await cms
    .getAccessibleMenus({
      location: 'frontend',
      req: options?.req ?? { user: null },
    })
    .catch(() => []);
  if (menus.length === 0) return [];
  const targetSlug = options?.menuSlug?.trim();
  const chosen = targetSlug
    ? menus.find((m) => m.slug === targetSlug)
    : menus[0];
  if (!chosen || !Array.isArray(chosen.items)) return [];
  const out: Array<{ label: string; href: string; openInNewTab?: boolean }> = [];
  flattenMenuNodesToNavLinks(chosen.items, out);
  return out;
}

export function sanitizeSocialLinks(
  links?: RVCMSThemeSocialLinks | null,
): ResolvedSocialLink[] {
  if (!links || typeof links !== 'object') return [];
  const order: Array<keyof RVCMSThemeSocialLinks> = [
    'instagram',
    'tiktok',
    'linkedin',
    'youtube',
    'x',
    'email',
  ];
  const resolved: ResolvedSocialLink[] = [];
  for (const kind of order) {
    const raw = links[kind];
    if (typeof raw !== 'string') continue;
    const href = normalizeSocialHref(kind, raw);
    if (href) {
      resolved.push({ kind, label: SOCIAL_LABELS[kind], href });
    }
  }
  return resolved;
}
