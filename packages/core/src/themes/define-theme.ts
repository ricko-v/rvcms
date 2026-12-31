import { ConfigError, ValidationError, type ValidationIssue } from '../errors.js';
import type {
  ResolvedSiteTheme,
  RVCMSSiteTheme,
  SiteThemeCardStyle,
  SiteThemeCategory,
  SiteThemeColorMode,
  SiteThemeCustomization,
  SiteThemeFontPairing,
  SiteThemeFooterStyle,
  SiteThemeHeaderStyle,
  SiteThemeHeroStyle,
  SiteThemeSectionLayout,
  SiteThemeSettingField,
  SiteThemeSettingType,
  SiteThemeTokens,
} from '../types/site-theme.js';

export const SITE_THEME_ID_REGEX = /^[a-z][a-z0-9-]{0,63}$/;
export const SITE_THEME_HEX_REGEX =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SETTING_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const SITE_THEME_CATEGORIES: ReadonlySet<SiteThemeCategory> = new Set([
  'editorial',
  'saas',
  'commerce',
  'creative',
  'corporate',
  'blog',
  'custom',
]);

export const SITE_THEME_COLOR_MODES: ReadonlySet<SiteThemeColorMode> = new Set([
  'light',
  'dark',
  'auto',
]);

export const SITE_THEME_FONT_PAIRINGS: ReadonlySet<SiteThemeFontPairing> =
  new Set(['editorial', 'modern', 'technical', 'classic']);

export const SITE_THEME_HEADER_STYLES: ReadonlySet<SiteThemeHeaderStyle> =
  new Set(['sticky', 'floating', 'centered', 'minimal', 'swiss-bar']);

export const SITE_THEME_SECTION_LAYOUTS: ReadonlySet<SiteThemeSectionLayout> =
  new Set([
    'classic-grid',
    'bento',
    'editorial-rows',
    'swiss-grid',
    'corporate-split',
    'single-column',
  ]);

export const SITE_THEME_HERO_STYLES: ReadonlySet<SiteThemeHeroStyle> = new Set([
  'editorial-grid',
  'spotlight-dark',
  'split-showcase',
  'bold-brutalist',
  'clean-centered',
  'minimal-prose',
]);

export const SITE_THEME_CARD_STYLES: ReadonlySet<SiteThemeCardStyle> = new Set([
  'elevated',
  'glass',
  'sharp',
  'bordered',
  'minimal',
]);

export const SITE_THEME_FOOTER_STYLES: ReadonlySet<SiteThemeFooterStyle> =
  new Set(['columns', 'minimal', 'centered']);

const SETTING_TYPES: ReadonlySet<SiteThemeSettingType> = new Set([
  'text',
  'color',
  'boolean',
  'select',
  'number',
]);

const COLOR_TOKEN_KEYS: ReadonlyArray<
  Exclude<keyof SiteThemeTokens, 'radius' | 'maxWidth'>
> = [
  'canvas',
  'surface',
  'surfaceAlt',
  'ink',
  'muted',
  'subtle',
  'border',
  'accent',
  'accentInk',
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertHexToken(
  value: unknown,
  label: string,
  themeId: string,
): string {
  if (typeof value !== 'string' || !SITE_THEME_HEX_REGEX.test(value.trim())) {
    throw new ConfigError(
      `Site theme "${themeId}" token "${label}" must be a valid hex color (e.g. #0f766e).`,
    );
  }
  return value.trim();
}

function assertSettingField(
  field: SiteThemeSettingField,
  themeId: string,
  seenKeys: Set<string>,
): SiteThemeSettingField {
  if (!field || typeof field !== 'object') {
    throw new ConfigError(
      `Site theme "${themeId}" contains an invalid setting definition.`,
    );
  }
  if (
    typeof field.key !== 'string' ||
    !SETTING_KEY_REGEX.test(field.key) ||
    FORBIDDEN_KEYS.has(field.key)
  ) {
    throw new ConfigError(
      `Site theme "${themeId}" setting key "${String(field.key)}" is invalid.`,
    );
  }
  if (seenKeys.has(field.key)) {
    throw new ConfigError(
      `Site theme "${themeId}" defines duplicate setting key "${field.key}".`,
    );
  }
  seenKeys.add(field.key);

  if (typeof field.label !== 'string' || !field.label.trim()) {
    throw new ConfigError(
      `Site theme "${themeId}" setting "${field.key}" must have a non-empty label.`,
    );
  }
  if (!SETTING_TYPES.has(field.type)) {
    throw new ConfigError(
      `Site theme "${themeId}" setting "${field.key}" uses unsupported type "${String(field.type)}".`,
    );
  }
  if (field.type === 'select') {
    if (!Array.isArray(field.options) || field.options.length === 0) {
      throw new ConfigError(
        `Site theme "${themeId}" select setting "${field.key}" must define at least one option.`,
      );
    }
    const seenOptions = new Set<string>();
    for (const opt of field.options) {
      if (
        !opt ||
        typeof opt.value !== 'string' ||
        !opt.value ||
        typeof opt.label !== 'string' ||
        !opt.label.trim()
      ) {
        throw new ConfigError(
          `Site theme "${themeId}" select setting "${field.key}" has an invalid option.`,
        );
      }
      if (seenOptions.has(opt.value)) {
        throw new ConfigError(
          `Site theme "${themeId}" select setting "${field.key}" has duplicate option value "${opt.value}".`,
        );
      }
      seenOptions.add(opt.value);
    }
  }
  if (field.type === 'color' && field.defaultValue !== undefined) {
    if (
      typeof field.defaultValue !== 'string' ||
      !SITE_THEME_HEX_REGEX.test(field.defaultValue.trim())
    ) {
      throw new ConfigError(
        `Site theme "${themeId}" color setting "${field.key}" has an invalid defaultValue.`,
      );
    }
  }

  return {
    key: field.key,
    label: field.label.trim(),
    type: field.type,
    ...(field.description ? { description: field.description } : {}),
    ...(field.defaultValue !== undefined
      ? { defaultValue: field.defaultValue }
      : {}),
    ...(field.options
      ? { options: field.options.map((o) => ({ label: o.label.trim(), value: o.value })) }
      : {}),
    ...(typeof field.min === 'number' && Number.isFinite(field.min)
      ? { min: field.min }
      : {}),
    ...(typeof field.max === 'number' && Number.isFinite(field.max)
      ? { max: field.max }
      : {}),
  };
}

export function defineTheme(theme: RVCMSSiteTheme): RVCMSSiteTheme {
  if (!theme || typeof theme !== 'object') {
    throw new ConfigError('Site theme must be an object.');
  }
  if (
    typeof theme.id !== 'string' ||
    !SITE_THEME_ID_REGEX.test(theme.id) ||
    FORBIDDEN_KEYS.has(theme.id)
  ) {
    throw new ConfigError(
      `Invalid site theme id "${String(theme.id)}". IDs must match ${SITE_THEME_ID_REGEX.source}.`,
    );
  }
  if (typeof theme.name !== 'string' || !theme.name.trim()) {
    throw new ConfigError(`Site theme "${theme.id}" must have a non-empty name.`);
  }
  if (typeof theme.description !== 'string' || !theme.description.trim()) {
    throw new ConfigError(
      `Site theme "${theme.id}" must have a non-empty description.`,
    );
  }
  if (!SITE_THEME_CATEGORIES.has(theme.category)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid category "${String(theme.category)}".`,
    );
  }

  if (!isPlainObject(theme.tokens)) {
    throw new ConfigError(`Site theme "${theme.id}" is missing tokens.`);
  }

  const normalizedTokens: SiteThemeTokens = {
    canvas: assertHexToken(theme.tokens.canvas, 'canvas', theme.id),
    surface: assertHexToken(theme.tokens.surface, 'surface', theme.id),
    surfaceAlt: assertHexToken(theme.tokens.surfaceAlt, 'surfaceAlt', theme.id),
    ink: assertHexToken(theme.tokens.ink, 'ink', theme.id),
    muted: assertHexToken(theme.tokens.muted, 'muted', theme.id),
    subtle: assertHexToken(theme.tokens.subtle, 'subtle', theme.id),
    border: assertHexToken(theme.tokens.border, 'border', theme.id),
    accent: assertHexToken(theme.tokens.accent, 'accent', theme.id),
    accentInk: assertHexToken(theme.tokens.accentInk, 'accentInk', theme.id),
    radius: Number(theme.tokens.radius),
    maxWidth: Number(theme.tokens.maxWidth),
  };

  // Validate all color keys defensively
  for (const key of COLOR_TOKEN_KEYS) {
    assertHexToken(normalizedTokens[key], key, theme.id);
  }

  if (
    !Number.isFinite(normalizedTokens.radius) ||
    normalizedTokens.radius < 0 ||
    normalizedTokens.radius > 32
  ) {
    throw new ConfigError(
      `Site theme "${theme.id}" token "radius" must be between 0 and 32.`,
    );
  }
  if (
    !Number.isFinite(normalizedTokens.maxWidth) ||
    normalizedTokens.maxWidth < 640 ||
    normalizedTokens.maxWidth > 1600
  ) {
    throw new ConfigError(
      `Site theme "${theme.id}" token "maxWidth" must be between 640 and 1600.`,
    );
  }

  if (!isPlainObject(theme.layout)) {
    throw new ConfigError(`Site theme "${theme.id}" is missing layout.`);
  }
  if (!SITE_THEME_COLOR_MODES.has(theme.layout.colorMode)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid colorMode "${String(theme.layout.colorMode)}".`,
    );
  }
  if (!SITE_THEME_FONT_PAIRINGS.has(theme.layout.fontPairing)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid fontPairing "${String(theme.layout.fontPairing)}".`,
    );
  }
  if (!SITE_THEME_HEADER_STYLES.has(theme.layout.headerStyle)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid headerStyle "${String(theme.layout.headerStyle)}".`,
    );
  }
  if (!SITE_THEME_HERO_STYLES.has(theme.layout.heroStyle)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid heroStyle "${String(theme.layout.heroStyle)}".`,
    );
  }
  if (!SITE_THEME_CARD_STYLES.has(theme.layout.cardStyle)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid cardStyle "${String(theme.layout.cardStyle)}".`,
    );
  }
  if (!SITE_THEME_FOOTER_STYLES.has(theme.layout.footerStyle)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid footerStyle "${String(theme.layout.footerStyle)}".`,
    );
  }
  const sectionLayout: SiteThemeSectionLayout =
    theme.layout.sectionLayout ?? 'classic-grid';
  if (!SITE_THEME_SECTION_LAYOUTS.has(sectionLayout)) {
    throw new ConfigError(
      `Site theme "${theme.id}" has invalid sectionLayout "${String(theme.layout.sectionLayout)}".`,
    );
  }

  const seenSettingKeys = new Set<string>();
  const settings = Array.isArray(theme.settings)
    ? theme.settings.map((field) =>
        assertSettingField(field, theme.id, seenSettingKeys),
      )
    : undefined;

  return {
    id: theme.id,
    name: theme.name.trim(),
    description: theme.description.trim(),
    category: theme.category,
    ...(theme.version ? { version: theme.version } : {}),
    ...(theme.author ? { author: theme.author } : {}),
    ...(Array.isArray(theme.tags)
      ? { tags: theme.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim()) }
      : {}),
    tokens: normalizedTokens,
    layout: {
      colorMode: theme.layout.colorMode,
      fontPairing: theme.layout.fontPairing,
      headerStyle: theme.layout.headerStyle,
      heroStyle: theme.layout.heroStyle,
      cardStyle: theme.layout.cardStyle,
      footerStyle: theme.layout.footerStyle,
      sectionLayout,
    },
    ...(settings ? { settings } : {}),
    ...(theme.preview ? { preview: { ...theme.preview } } : {}),
  };
}

function validateEnumOverride<T extends string>(
  raw: unknown,
  allowlist: ReadonlySet<T>,
  path: string,
  strict: boolean,
  issues: ValidationIssue[],
): T | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw === 'string' && allowlist.has(raw as T)) {
    return raw as T;
  }
  if (strict) {
    issues.push({
      path,
      message: `Invalid value "${String(raw)}". Allowed: ${Array.from(allowlist).join(', ')}.`,
    });
  }
  return undefined;
}

function validateHexOverride(
  raw: unknown,
  path: string,
  strict: boolean,
  issues: ValidationIssue[],
): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw === 'string' && SITE_THEME_HEX_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  if (strict) {
    issues.push({
      path,
      message: 'Must be a valid hex color (e.g. #0f766e).',
    });
  }
  return undefined;
}

export function sanitizeSiteThemeCustomization(
  raw: unknown,
  theme: RVCMSSiteTheme,
  strict: boolean,
): SiteThemeCustomization {
  if (!isPlainObject(raw)) {
    if (strict && raw !== undefined) {
      throw new ValidationError([
        {
          path: 'customization',
          message: 'customization must be an object.',
        },
      ]);
    }
    return {};
  }

  const issues: ValidationIssue[] = [];
  const result: SiteThemeCustomization = {};

  for (const colorKey of ['accent', 'canvas', 'surface'] as const) {
    const val = validateEnumOrHexColor(raw, colorKey, strict, issues);
    if (val !== undefined) result[colorKey] = val;
  }

  if (raw.radius !== undefined) {
    if (raw.radius === null) {
      result.radius = null;
    } else if (
      typeof raw.radius === 'number' &&
      Number.isFinite(raw.radius) &&
      raw.radius >= 0 &&
      raw.radius <= 32
    ) {
      result.radius = Math.round(raw.radius);
    } else if (strict) {
      issues.push({
        path: 'customization.radius',
        message: 'radius must be a number between 0 and 32.',
      });
    }
  }

  const fontPairing = validateEnumOverride(
    raw.fontPairing,
    SITE_THEME_FONT_PAIRINGS,
    'customization.fontPairing',
    strict,
    issues,
  );
  if (fontPairing !== undefined) result.fontPairing = fontPairing;

  const headerStyle = validateEnumOverride(
    raw.headerStyle,
    SITE_THEME_HEADER_STYLES,
    'customization.headerStyle',
    strict,
    issues,
  );
  if (headerStyle !== undefined) result.headerStyle = headerStyle;

  const heroStyle = validateEnumOverride(
    raw.heroStyle,
    SITE_THEME_HERO_STYLES,
    'customization.heroStyle',
    strict,
    issues,
  );
  if (heroStyle !== undefined) result.heroStyle = heroStyle;

  const cardStyle = validateEnumOverride(
    raw.cardStyle,
    SITE_THEME_CARD_STYLES,
    'customization.cardStyle',
    strict,
    issues,
  );
  if (cardStyle !== undefined) result.cardStyle = cardStyle;

  const sectionLayout = validateEnumOverride(
    raw.sectionLayout,
    SITE_THEME_SECTION_LAYOUTS,
    'customization.sectionLayout',
    strict,
    issues,
  );
  if (sectionLayout !== undefined) result.sectionLayout = sectionLayout;

  const colorMode = validateEnumOverride(
    raw.colorMode,
    SITE_THEME_COLOR_MODES,
    'customization.colorMode',
    strict,
    issues,
  );
  if (colorMode !== undefined) result.colorMode = colorMode;

  if (raw.customSettings !== undefined) {
    if (!isPlainObject(raw.customSettings)) {
      if (strict) {
        issues.push({
          path: 'customization.customSettings',
          message: 'customSettings must be an object.',
        });
      }
    } else {
      const settingDefs = new Map(
        (theme.settings ?? []).map((field) => [field.key, field]),
      );
      const cleanCustom: Record<string, string | number | boolean> = {};
      for (const key of Object.keys(raw.customSettings)) {
        if (FORBIDDEN_KEYS.has(key)) {
          if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: 'Forbidden setting key.',
            });
          }
          continue;
        }
        const def = settingDefs.get(key);
        if (!def) {
          if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: `Unknown theme setting "${key}".`,
            });
          }
          continue;
        }
        const value = raw.customSettings[key];
        if (def.type === 'boolean') {
          if (typeof value === 'boolean') cleanCustom[key] = value;
          else if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: 'Must be a boolean.',
            });
          }
        } else if (def.type === 'text') {
          if (typeof value === 'string' && value.length <= 240) {
            cleanCustom[key] = value;
          } else if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: 'Must be a string (max 240 chars).',
            });
          }
        } else if (def.type === 'color') {
          if (typeof value === 'string' && SITE_THEME_HEX_REGEX.test(value.trim())) {
            cleanCustom[key] = value.trim();
          } else if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: 'Must be a valid hex color.',
            });
          }
        } else if (def.type === 'select') {
          const allowed = new Set((def.options ?? []).map((o) => o.value));
          if (typeof value === 'string' && allowed.has(value)) {
            cleanCustom[key] = value;
          } else if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: `Must be one of: ${Array.from(allowed).join(', ')}.`,
            });
          }
        } else if (def.type === 'number') {
          const minOk = def.min === undefined || (typeof value === 'number' && value >= def.min);
          const maxOk = def.max === undefined || (typeof value === 'number' && value <= def.max);
          if (typeof value === 'number' && Number.isFinite(value) && minOk && maxOk) {
            cleanCustom[key] = value;
          } else if (strict) {
            issues.push({
              path: `customization.customSettings.${key}`,
              message: 'Must be a finite number within allowed bounds.',
            });
          }
        }
      }
      if (Object.keys(cleanCustom).length > 0) {
        result.customSettings = cleanCustom;
      }
    }
  }

  if (issues.length > 0) {
    throw new ValidationError(issues);
  }

  return result;
}

function validateEnumOrHexColor(
  raw: Record<string, unknown>,
  key: 'accent' | 'canvas' | 'surface',
  strict: boolean,
  issues: ValidationIssue[],
): string | null | undefined {
  return validateHexOverride(raw[key], `customization.${key}`, strict, issues);
}

export function resolveSiteTheme(
  theme: RVCMSSiteTheme,
  customization: SiteThemeCustomization = {},
  isPreview = false,
): ResolvedSiteTheme {
  const customValues: Record<string, string | number | boolean> = {};
  for (const field of theme.settings ?? []) {
    if (field.defaultValue !== undefined) {
      customValues[field.key] = field.defaultValue;
    }
  }
  if (customization.customSettings) {
    for (const [k, v] of Object.entries(customization.customSettings)) {
      if (!FORBIDDEN_KEYS.has(k)) {
        customValues[k] = v;
      }
    }
  }

  return {
    id: theme.id,
    name: theme.name,
    description: theme.description,
    category: theme.category,
    ...(theme.version ? { version: theme.version } : {}),
    ...(theme.author ? { author: theme.author } : {}),
    tags: theme.tags ?? [],
    tokens: {
      ...theme.tokens,
      ...(typeof customization.accent === 'string'
        ? { accent: customization.accent }
        : {}),
      ...(typeof customization.canvas === 'string'
        ? { canvas: customization.canvas }
        : {}),
      ...(typeof customization.surface === 'string'
        ? { surface: customization.surface }
        : {}),
      ...(typeof customization.radius === 'number'
        ? { radius: customization.radius }
        : {}),
    },
    layout: {
      ...theme.layout,
      ...(customization.colorMode ? { colorMode: customization.colorMode } : {}),
      ...(customization.fontPairing
        ? { fontPairing: customization.fontPairing }
        : {}),
      ...(customization.headerStyle
        ? { headerStyle: customization.headerStyle }
        : {}),
      ...(customization.heroStyle ? { heroStyle: customization.heroStyle } : {}),
      ...(customization.cardStyle ? { cardStyle: customization.cardStyle } : {}),
      sectionLayout:
        customization.sectionLayout ??
        theme.layout.sectionLayout ??
        'classic-grid',
    },
    settings: theme.settings ?? [],
    customValues,
    customization,
    ...(theme.preview ? { preview: { ...theme.preview } } : {}),
    isPreview,
  };
}
