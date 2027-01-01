import {
  getSiteThemeDarkTokens,
  getSiteThemeLightTokens,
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
