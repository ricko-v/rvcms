export const VISUAL_EDITING_QUERY_PARAM = 'rvcms_visual';

export interface RVCMSThemePreviewPayload {
  themeId: string;
  colorMode: 'light' | 'dark' | 'auto';
  colorScheme: 'light' | 'dark' | 'light dark';
  fontPairing: 'editorial' | 'modern' | 'technical' | 'classic';
  headerStyle: 'sticky' | 'floating' | 'centered' | 'minimal' | 'swiss-bar';
  heroStyle:
    | 'editorial-grid'
    | 'spotlight-dark'
    | 'split-showcase'
    | 'bold-brutalist'
    | 'clean-centered'
    | 'minimal-prose';
  cardStyle: 'elevated' | 'glass' | 'sharp' | 'bordered' | 'minimal';
  sectionLayout:
    | 'classic-grid'
    | 'bento'
    | 'editorial-rows'
    | 'swiss-grid'
    | 'corporate-split'
    | 'single-column';
  cssVars: Record<string, string>;
  uppercaseButtons?: boolean;
  gridOverlay?: boolean;
}

export type RVCMSVisualEditingMessage =
  | { type: 'rvcms:preview-ready' }
  | { type: 'rvcms:select-block'; field: string; index: number }
  | {
      type: 'rvcms:highlight-block';
      field: string;
      index: number;
      scroll?: boolean;
    }
  | { type: 'rvcms:clear-highlight' }
  | { type: 'rvcms:set-mode'; interactive: boolean }
  | { type: 'rvcms:theme-preview-ready' }
  | { type: 'rvcms:theme-preview'; payload: RVCMSThemePreviewPayload };

const ALLOWED_THEME_COLOR_MODES = new Set(['light', 'dark', 'auto']);
const ALLOWED_THEME_COLOR_SCHEMES = new Set(['light', 'dark', 'light dark']);
const ALLOWED_THEME_FONT_PAIRINGS = new Set([
  'editorial',
  'modern',
  'technical',
  'classic',
]);
const ALLOWED_THEME_HEADER_STYLES = new Set([
  'sticky',
  'floating',
  'centered',
  'minimal',
  'swiss-bar',
]);
const ALLOWED_THEME_HERO_STYLES = new Set([
  'editorial-grid',
  'spotlight-dark',
  'split-showcase',
  'bold-brutalist',
  'clean-centered',
  'minimal-prose',
]);
const ALLOWED_THEME_CARD_STYLES = new Set([
  'elevated',
  'glass',
  'sharp',
  'bordered',
  'minimal',
]);
const ALLOWED_THEME_SECTION_LAYOUTS = new Set([
  'classic-grid',
  'bento',
  'editorial-rows',
  'swiss-grid',
  'corporate-split',
  'single-column',
]);
const ALLOWED_THEME_CSS_VARS = new Set([
  '--rv-canvas',
  '--rv-surface',
  '--rv-surface-alt',
  '--rv-ink',
  '--rv-muted',
  '--rv-subtle',
  '--rv-border',
  '--rv-accent',
  '--rv-accent-ink',
  '--rv-radius',
  '--rv-max-width',
  '--rv-dark-canvas',
  '--rv-dark-surface',
  '--rv-dark-surface-alt',
  '--rv-dark-ink',
  '--rv-dark-muted',
  '--rv-dark-subtle',
  '--rv-dark-border',
  '--bg',
  '--site-bg',
  '--accent',
  '--site-accent',
]);
const THEME_HEX_VALUE_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const THEME_PX_VALUE_RE = /^\d{1,4}px$/;

function isValidThemePreviewPayload(
  value: unknown,
): value is RVCMSThemePreviewPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const p = value as Record<string, unknown>;
  if (typeof p.themeId !== 'string' || !p.themeId.trim() || p.themeId.length > 64) {
    return false;
  }
  if (typeof p.colorMode !== 'string' || !ALLOWED_THEME_COLOR_MODES.has(p.colorMode)) {
    return false;
  }
  if (
    typeof p.colorScheme !== 'string' ||
    !ALLOWED_THEME_COLOR_SCHEMES.has(p.colorScheme)
  ) {
    return false;
  }
  if (
    typeof p.fontPairing !== 'string' ||
    !ALLOWED_THEME_FONT_PAIRINGS.has(p.fontPairing)
  ) {
    return false;
  }
  if (
    typeof p.headerStyle !== 'string' ||
    !ALLOWED_THEME_HEADER_STYLES.has(p.headerStyle)
  ) {
    return false;
  }
  if (typeof p.heroStyle !== 'string' || !ALLOWED_THEME_HERO_STYLES.has(p.heroStyle)) {
    return false;
  }
  if (typeof p.cardStyle !== 'string' || !ALLOWED_THEME_CARD_STYLES.has(p.cardStyle)) {
    return false;
  }
  if (
    typeof p.sectionLayout !== 'string' ||
    !ALLOWED_THEME_SECTION_LAYOUTS.has(p.sectionLayout)
  ) {
    return false;
  }
  if (
    p.uppercaseButtons !== undefined &&
    typeof p.uppercaseButtons !== 'boolean'
  ) {
    return false;
  }
  if (p.gridOverlay !== undefined && typeof p.gridOverlay !== 'boolean') {
    return false;
  }
  if (!p.cssVars || typeof p.cssVars !== 'object' || Array.isArray(p.cssVars)) {
    return false;
  }
  const vars = p.cssVars as Record<string, unknown>;
  for (const key of Object.keys(vars)) {
    if (!ALLOWED_THEME_CSS_VARS.has(key)) {
      return false;
    }
    const val = vars[key];
    if (
      typeof val !== 'string' ||
      (!THEME_HEX_VALUE_RE.test(val) && !THEME_PX_VALUE_RE.test(val))
    ) {
      return false;
    }
  }
  return true;
}

function isNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0
  );
}

export function isVisualEditingMessage(
  data: unknown,
): data is RVCMSVisualEditingMessage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const msg = data as Record<string, unknown>;
  switch (msg.type) {
    case 'rvcms:preview-ready':
    case 'rvcms:clear-highlight':
    case 'rvcms:theme-preview-ready':
      return true;
    case 'rvcms:theme-preview':
      return isValidThemePreviewPayload(msg.payload);
    case 'rvcms:select-block':
      return (
        typeof msg.field === 'string' &&
        msg.field.length > 0 &&
        isNonNegativeInt(msg.index)
      );
    case 'rvcms:highlight-block':
      return (
        typeof msg.field === 'string' &&
        msg.field.length > 0 &&
        isNonNegativeInt(msg.index) &&
        (msg.scroll === undefined || typeof msg.scroll === 'boolean')
      );
    case 'rvcms:set-mode':
      return typeof msg.interactive === 'boolean';
    default:
      return false;
  }
}

export function appendVisualEditingParam(path: string): string {
  const hashIdx = path.indexOf('#');
  const hash = hashIdx >= 0 ? path.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const queryIdx = beforeHash.indexOf('?');
  const basePath = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
  const rawQuery = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';

  const params = new URLSearchParams(rawQuery);
  params.set(VISUAL_EDITING_QUERY_PARAM, '1');
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ''}${hash}`;
}

export interface RVCMSBlockDataAttributes {
  'data-rvcms-block-field': string;
  'data-rvcms-block-index': string;
  'data-rvcms-block-type'?: string;
  'data-rvcms-block-label'?: string;
}

export function rvcmsBlockProps(
  field: string,
  index: number,
  blockType?: string,
  label?: string,
): RVCMSBlockDataAttributes {
  return {
    'data-rvcms-block-field': field,
    'data-rvcms-block-index': String(index),
    ...(blockType ? { 'data-rvcms-block-type': blockType } : {}),
    ...(label ? { 'data-rvcms-block-label': label } : {}),
  };
}
