import type {
  MenuItemNode,
  RequestContext,
  ResolvedSiteTheme,
  RVCMS,
} from '@rvcms/core';
import { extractCredentials } from '../api/cookies.js';
import { safeThemeHref } from './pure.js';

export {
  buildWhatsAppUrl,
  computeReadableAccentInk,
  getBlockWrapperStyleProps,
  getClientSiteThemeDarkTokens,
  getClientSiteThemeLightTokens,
  getThemeHtmlProps,
  hexLuminance,
  isDarkHex,
  resolveClientSiteTheme,
  safeThemeHref,
  safeThemeMediaUrl,
  sanitizeBlockStyle,
  sanitizeGaMeasurementId,
  sanitizeMetaPixelId,
  sanitizeSocialLinks,
  sanitizeWhatsAppNumber,
  type ClientNeutralSurfaces,
  type ResolvedSocialLink,
  type RVCMSBlockStyle,
  type RVCMSThemeSocialLinks,
  type ThemeHtmlProps,
} from './pure.js';

export const SITE_THEME_PREVIEW_QUERY_PARAM = 'rvcms_theme';
export const SITE_THEME_DRAFT_QUERY_PARAM = 'rvcms_theme_draft';
const MAX_DRAFT_THEME_PARAM_LEN = 4096;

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
