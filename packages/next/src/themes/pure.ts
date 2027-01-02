import type {
  ResolvedSiteTheme,
  SiteThemeCategory,
  SiteThemeCustomization,
  SiteThemeSummary,
  SiteThemeTokens,
} from '@rvcms/core';
import type { CSSProperties } from 'react';

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const META_PIXEL_ID_RE = /^\d{8,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

/* ----------------------------------------------------------------------------
 * Pure color / light-dark palette helpers (zero runtime @rvcms/core imports)
 * -------------------------------------------------------------------------- */

export interface ClientNeutralSurfaces {
  canvas: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  subtle: string;
  border: string;
}

const WARM_DARK: ClientNeutralSurfaces = {
  canvas: '#11100e',
  surface: '#1a1815',
  surfaceAlt: '#24211c',
  border: '#2f2b25',
  ink: '#f5f1ea',
  muted: '#b8b1a6',
  subtle: '#8c857b',
};

const SLATE_DARK: ClientNeutralSurfaces = {
  canvas: '#0b1120',
  surface: '#131c2e',
  surfaceAlt: '#1b263b',
  border: '#263348',
  ink: '#f1f5f9',
  muted: '#94a3b8',
  subtle: '#64748b',
};

const NEUTRAL_DARK: ClientNeutralSurfaces = {
  canvas: '#0c0c0e',
  surface: '#161619',
  surfaceAlt: '#202024',
  border: '#34343a',
  ink: '#f5f5f5',
  muted: '#a3a3a8',
  subtle: '#73737a',
};

const SAAS_DARK: ClientNeutralSurfaces = {
  canvas: '#090b10',
  surface: '#111521',
  surfaceAlt: '#181e2e',
  border: '#252d40',
  ink: '#f3f5f9',
  muted: '#a3aec2',
  subtle: '#738099',
};

const DARK_PALETTES: Record<SiteThemeCategory, ClientNeutralSurfaces> = {
  editorial: WARM_DARK,
  commerce: WARM_DARK,
  blog: WARM_DARK,
  corporate: SLATE_DARK,
  creative: NEUTRAL_DARK,
  saas: SAAS_DARK,
  custom: SAAS_DARK,
};

const WARM_LIGHT: ClientNeutralSurfaces = {
  canvas: '#f6f1e9',
  surface: '#fdfaf5',
  surfaceAlt: '#efe8db',
  border: '#dfd7c9',
  ink: '#181512',
  muted: '#57534e',
  subtle: '#78716c',
};

const COOL_LIGHT: ClientNeutralSurfaces = {
  canvas: '#f8fafc',
  surface: '#ffffff',
  surfaceAlt: '#f1f5f9',
  border: '#e2e8f0',
  ink: '#0f172a',
  muted: '#475569',
  subtle: '#64748b',
};

const LIGHT_PALETTES: Record<SiteThemeCategory, ClientNeutralSurfaces> = {
  editorial: WARM_LIGHT,
  commerce: WARM_LIGHT,
  blog: WARM_LIGHT,
  corporate: COOL_LIGHT,
  creative: COOL_LIGHT,
  saas: COOL_LIGHT,
  custom: COOL_LIGHT,
};

export function hexLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  let r: number;
  let g: number;
  let b: number;
  if (clean.length === 3 || clean.length === 4) {
    r = Number.parseInt(clean[0]! + clean[0]!, 16);
    g = Number.parseInt(clean[1]! + clean[1]!, 16);
    b = Number.parseInt(clean[2]! + clean[2]!, 16);
  } else if (clean.length === 6 || clean.length === 8) {
    r = Number.parseInt(clean.slice(0, 2), 16);
    g = Number.parseInt(clean.slice(2, 4), 16);
    b = Number.parseInt(clean.slice(4, 6), 16);
  } else {
    return 0.5;
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return 0.5;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkHex(hex: string): boolean {
  return hexLuminance(hex) < 0.45;
}

export function computeReadableAccentInk(hex: string): string {
  return hexLuminance(hex) > 0.6 ? '#0b1220' : '#ffffff';
}

export function getClientSiteThemeLightTokens(
  theme: Pick<ResolvedSiteTheme, 'category' | 'tokens'>,
): ClientNeutralSurfaces {
  if (!isDarkHex(theme.tokens.canvas)) {
    return {
      canvas: theme.tokens.canvas,
      surface: theme.tokens.surface,
      surfaceAlt: theme.tokens.surfaceAlt,
      ink: theme.tokens.ink,
      muted: theme.tokens.muted,
      subtle: theme.tokens.subtle,
      border: theme.tokens.border,
    };
  }
  return LIGHT_PALETTES[theme.category] ?? COOL_LIGHT;
}

export function getClientSiteThemeDarkTokens(
  theme: Pick<ResolvedSiteTheme, 'category' | 'tokens'>,
): ClientNeutralSurfaces {
  if (isDarkHex(theme.tokens.canvas)) {
    return {
      canvas: theme.tokens.canvas,
      surface: theme.tokens.surface,
      surfaceAlt: theme.tokens.surfaceAlt,
      ink: theme.tokens.ink,
      muted: theme.tokens.muted,
      subtle: theme.tokens.subtle,
      border: theme.tokens.border,
    };
  }
  return DARK_PALETTES[theme.category] ?? SAAS_DARK;
}

export function resolveClientSiteTheme(
  summary: SiteThemeSummary,
  customization?: SiteThemeCustomization | null,
  isPreview = false,
): ResolvedSiteTheme {
  const colorMode = customization?.colorMode ?? summary.layout.colorMode;
  let tokens: SiteThemeTokens = { ...summary.tokens };

  if (colorMode === 'dark' && !isDarkHex(tokens.canvas)) {
    const dark = DARK_PALETTES[summary.category] ?? SAAS_DARK;
    tokens = { ...tokens, ...dark };
  } else if (colorMode !== 'dark' && isDarkHex(tokens.canvas)) {
    const light = LIGHT_PALETTES[summary.category] ?? COOL_LIGHT;
    tokens = { ...tokens, ...light };
  }

  if (
    typeof customization?.canvas === 'string' &&
    HEX_COLOR_RE.test(customization.canvas)
  ) {
    if (
      (colorMode === 'dark' && isDarkHex(customization.canvas)) ||
      (colorMode !== 'dark' && !isDarkHex(customization.canvas))
    ) {
      tokens.canvas = customization.canvas;
    }
  }
  if (
    typeof customization?.surface === 'string' &&
    HEX_COLOR_RE.test(customization.surface)
  ) {
    if (
      (colorMode === 'dark' && isDarkHex(customization.surface)) ||
      (colorMode !== 'dark' && !isDarkHex(customization.surface))
    ) {
      tokens.surface = customization.surface;
    }
  }
  if (
    typeof customization?.accent === 'string' &&
    HEX_COLOR_RE.test(customization.accent)
  ) {
    tokens.accent = customization.accent;
    tokens.accentInk = computeReadableAccentInk(customization.accent);
  }
  if (
    typeof customization?.radius === 'number' &&
    Number.isFinite(customization.radius)
  ) {
    tokens.radius = Math.max(0, Math.min(32, Math.round(customization.radius)));
  }

  const customValues: Record<string, string | number | boolean> = {};
  for (const field of summary.settings ?? []) {
    if (field.defaultValue !== undefined) {
      customValues[field.key] = field.defaultValue;
    }
  }
  if (customization?.customSettings) {
    Object.assign(customValues, customization.customSettings);
  }

  return {
    ...summary,
    tags: summary.tags ?? [],
    settings: summary.settings ?? [],
    tokens,
    layout: {
      ...summary.layout,
      colorMode,
      fontPairing: customization?.fontPairing ?? summary.layout.fontPairing,
      headerStyle: customization?.headerStyle ?? summary.layout.headerStyle,
      heroStyle: customization?.heroStyle ?? summary.layout.heroStyle,
      cardStyle: customization?.cardStyle ?? summary.layout.cardStyle,
      sectionLayout:
        customization?.sectionLayout ??
        summary.layout.sectionLayout ??
        'classic-grid',
    },
    customValues,
    customization: customization ?? {},
    isPreview,
  };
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

  const lightTokens = getClientSiteThemeLightTokens(theme);
  const darkTokens = getClientSiteThemeDarkTokens(theme);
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

/* ----------------------------------------------------------------------------
 * Per-section `_style` sanitizer & wrapper CSS props
 * -------------------------------------------------------------------------- */

export interface RVCMSBlockStyle {
  bgColor?: string;
  textColor?: string;
  accentColor?: string;
  paddingY?: 'compact' | 'normal' | 'spacious';
  align?: 'left' | 'center';
  hidden?: boolean;
}

export function sanitizeBlockStyle(raw: unknown): RVCMSBlockStyle | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const out: RVCMSBlockStyle = {};

  if (typeof obj.bgColor === 'string' && HEX_COLOR_RE.test(obj.bgColor.trim())) {
    out.bgColor = obj.bgColor.trim();
  }
  if (
    typeof obj.textColor === 'string' &&
    HEX_COLOR_RE.test(obj.textColor.trim())
  ) {
    out.textColor = obj.textColor.trim();
  }
  if (
    typeof obj.accentColor === 'string' &&
    HEX_COLOR_RE.test(obj.accentColor.trim())
  ) {
    out.accentColor = obj.accentColor.trim();
  }
  if (
    obj.paddingY === 'compact' ||
    obj.paddingY === 'normal' ||
    obj.paddingY === 'spacious'
  ) {
    out.paddingY = obj.paddingY;
  }
  if (obj.align === 'left' || obj.align === 'center') {
    out.align = obj.align;
  }
  if (obj.hidden === true) {
    out.hidden = true;
  }

  return Object.keys(out).length > 0 ? out : null;
}

export function getBlockWrapperStyleProps(rawStyle: unknown): {
  className: string;
  style?: CSSProperties;
  dataAttrs: Record<string, string>;
  hidden: boolean;
} {
  const parsed = sanitizeBlockStyle(rawStyle);
  if (!parsed) {
    return { className: 'rv-block-wrap', dataAttrs: {}, hidden: false };
  }

  const vars: Record<string, string> = {};
  const dataAttrs: Record<string, string> = {};

  if (parsed.bgColor) {
    vars['--rv-block-bg'] = parsed.bgColor;
    dataAttrs['data-rv-block-bg'] = 'custom';
  }
  if (parsed.textColor) {
    vars['--rv-block-ink'] = parsed.textColor;
    dataAttrs['data-rv-block-ink'] = 'custom';
  }
  if (parsed.accentColor) {
    vars['--rv-block-accent'] = parsed.accentColor;
    vars['--rv-block-accent-ink'] = computeReadableAccentInk(parsed.accentColor);
    dataAttrs['data-rv-block-accent'] = 'custom';
  }
  if (parsed.paddingY) {
    dataAttrs['data-rv-block-pad'] = parsed.paddingY;
  }
  if (parsed.align) {
    dataAttrs['data-rv-block-align'] = parsed.align;
  }
  if (parsed.hidden) {
    dataAttrs['data-rv-block-hidden'] = 'true';
  }

  return {
    className: 'rv-block-wrap',
    style: Object.keys(vars).length > 0 ? (vars as CSSProperties) : undefined,
    dataAttrs,
    hidden: Boolean(parsed.hidden),
  };
}
