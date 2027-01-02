'use client';

import {
  BgColorsOutlined,
  CheckCircleFilled,
  DownloadOutlined,
  EyeOutlined,
  ImportOutlined,
  ReloadOutlined,
  SearchOutlined,
  SkinOutlined,
  ThunderboltOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type {
  SiteThemeCardStyle,
  SiteThemeCategory,
  SiteThemeColorMode,
  SiteThemeCustomization,
  SiteThemeFontPairing,
  SiteThemeHeaderStyle,
  SiteThemeHeroStyle,
  SiteThemeSectionLayout,
  SiteThemeSummary,
} from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  ColorPicker,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Slider,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isVisualEditingMessage,
  type RVCMSThemePreviewPayload,
} from '../../visual-editing/protocol.js';
import type { RVCMSApiClient, SiteThemesResponse } from '../lib/api-client.js';
import { useAdminUiPrefs } from '../lib/admin-ui-prefs.js';

export interface ThemesViewProps {
  api: RVCMSApiClient;
}

const FONT_PAIRING_OPTIONS: Array<{ label: string; value: SiteThemeFontPairing }> = [
  { label: 'Editorial Serif', value: 'editorial' },
  { label: 'Modern Geometric', value: 'modern' },
  { label: 'Technical Mono', value: 'technical' },
  { label: 'Classic Book', value: 'classic' },
];

const COLOR_MODE_OPTIONS: Array<{ label: string; value: SiteThemeColorMode }> = [
  { label: 'Auto (System)', value: 'auto' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

const HEADER_STYLE_OPTIONS: Array<{ label: string; value: SiteThemeHeaderStyle }> = [
  { label: 'Sticky Bar', value: 'sticky' },
  { label: 'Floating Glass Pill', value: 'floating' },
  { label: 'Centered Brand (2-Row)', value: 'centered' },
  { label: 'Swiss Brutalist Bar', value: 'swiss-bar' },
  { label: 'Minimal Line', value: 'minimal' },
];

const SECTION_LAYOUT_OPTIONS: Array<{ label: string; value: SiteThemeSectionLayout }> = [
  { label: 'Classic 3-Col Grid', value: 'classic-grid' },
  { label: 'SaaS Bento Grid', value: 'bento' },
  { label: 'Editorial Rows', value: 'editorial-rows' },
  { label: 'Swiss Zero-Gap Grid', value: 'swiss-grid' },
  { label: 'Corporate Split', value: 'corporate-split' },
  { label: 'Single-Column Stream', value: 'single-column' },
];

const HERO_STYLE_OPTIONS: Array<{ label: string; value: SiteThemeHeroStyle }> = [
  { label: 'Editorial Grid', value: 'editorial-grid' },
  { label: 'Spotlight Dark', value: 'spotlight-dark' },
  { label: 'Split Showcase', value: 'split-showcase' },
  { label: 'Bold Brutalist', value: 'bold-brutalist' },
  { label: 'Clean Centered', value: 'clean-centered' },
  { label: 'Minimal Prose', value: 'minimal-prose' },
];

const CARD_STYLE_OPTIONS: Array<{ label: string; value: SiteThemeCardStyle }> = [
  { label: 'Elevated', value: 'elevated' },
  { label: 'Glass', value: 'glass' },
  { label: 'Sharp Brutalist', value: 'sharp' },
  { label: 'Bordered', value: 'bordered' },
  { label: 'Minimal Rule', value: 'minimal' },
];

function extractHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object' && 'toHexString' in value) {
    const fn = (value as { toHexString?: () => string }).toHexString;
    if (typeof fn === 'function') return fn.call(value);
  }
  return fallback;
}

type PreviewNeutralSurfaces = {
  canvas: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  ink: string;
  muted: string;
  subtle: string;
};

const WARM_PREVIEW_DARK: PreviewNeutralSurfaces = {
  canvas: '#11100e',
  surface: '#1a1815',
  surfaceAlt: '#24211c',
  border: '#2f2b25',
  ink: '#f5f1ea',
  muted: '#b8b1a6',
  subtle: '#8c857b',
};

const SLATE_PREVIEW_DARK: PreviewNeutralSurfaces = {
  canvas: '#0b1120',
  surface: '#131c2e',
  surfaceAlt: '#1b263b',
  border: '#263348',
  ink: '#f1f5f9',
  muted: '#94a3b8',
  subtle: '#64748b',
};

const NEUTRAL_PREVIEW_DARK: PreviewNeutralSurfaces = {
  canvas: '#0c0c0e',
  surface: '#161619',
  surfaceAlt: '#202024',
  border: '#34343a',
  ink: '#f5f5f5',
  muted: '#a3a3a8',
  subtle: '#73737a',
};

const SAAS_PREVIEW_DARK: PreviewNeutralSurfaces = {
  canvas: '#090b10',
  surface: '#111521',
  surfaceAlt: '#181e2e',
  border: '#252d40',
  ink: '#f3f5f9',
  muted: '#a3aec2',
  subtle: '#738099',
};

const PREVIEW_DARK_PALETTES: Record<SiteThemeCategory, PreviewNeutralSurfaces> = {
  editorial: WARM_PREVIEW_DARK,
  commerce: WARM_PREVIEW_DARK,
  blog: WARM_PREVIEW_DARK,
  corporate: SLATE_PREVIEW_DARK,
  creative: NEUTRAL_PREVIEW_DARK,
  saas: SAAS_PREVIEW_DARK,
  custom: SAAS_PREVIEW_DARK,
};

const WARM_PREVIEW_LIGHT: PreviewNeutralSurfaces = {
  canvas: '#f6f1e9',
  surface: '#fdfaf5',
  surfaceAlt: '#efe8db',
  border: '#dfd7c9',
  ink: '#181512',
  muted: '#57534e',
  subtle: '#78716c',
};

const COOL_PREVIEW_LIGHT: PreviewNeutralSurfaces = {
  canvas: '#f8fafc',
  surface: '#ffffff',
  surfaceAlt: '#f1f5f9',
  border: '#e2e8f0',
  ink: '#0f172a',
  muted: '#475569',
  subtle: '#64748b',
};

const PREVIEW_LIGHT_PALETTES: Record<SiteThemeCategory, PreviewNeutralSurfaces> = {
  editorial: WARM_PREVIEW_LIGHT,
  commerce: WARM_PREVIEW_LIGHT,
  blog: WARM_PREVIEW_LIGHT,
  corporate: COOL_PREVIEW_LIGHT,
  creative: COOL_PREVIEW_LIGHT,
  saas: COOL_PREVIEW_LIGHT,
  custom: COOL_PREVIEW_LIGHT,
};

const READING_WIDTH_PX: Record<string, number> = {
  narrow: 640,
  comfortable: 760,
  wide: 920,
};

function hexLuminance(hex: string): number {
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

function isDarkHex(hex: string): boolean {
  return hexLuminance(hex) < 0.45;
}

function resolvePreviewTokens(
  theme: SiteThemeSummary,
  customization?: SiteThemeCustomization,
) {
  const mode = customization?.colorMode ?? theme.layout.colorMode;
  let canvas = theme.tokens.canvas;
  let surface = theme.tokens.surface;
  let surfaceAlt = theme.tokens.surfaceAlt;
  let border = theme.tokens.border;
  let ink = theme.tokens.ink;
  let muted = theme.tokens.muted;
  let subtle = theme.tokens.subtle;

  if (mode === 'dark') {
    if (!isDarkHex(canvas)) {
      const dark = PREVIEW_DARK_PALETTES[theme.category] ?? SAAS_PREVIEW_DARK;
      canvas = dark.canvas;
      surface = dark.surface;
      surfaceAlt = dark.surfaceAlt;
      border = dark.border;
      ink = dark.ink;
      muted = dark.muted;
      subtle = dark.subtle;
    }
    if (typeof customization?.canvas === 'string' && isDarkHex(customization.canvas)) {
      canvas = customization.canvas;
    }
    if (typeof customization?.surface === 'string' && isDarkHex(customization.surface)) {
      surface = customization.surface;
    }
  } else {
    if (isDarkHex(canvas)) {
      const light = PREVIEW_LIGHT_PALETTES[theme.category] ?? COOL_PREVIEW_LIGHT;
      canvas = light.canvas;
      surface = light.surface;
      surfaceAlt = light.surfaceAlt;
      border = light.border;
      ink = light.ink;
      muted = light.muted;
      subtle = light.subtle;
    }
    if (typeof customization?.canvas === 'string' && !isDarkHex(customization.canvas)) {
      canvas = customization.canvas;
    }
    if (typeof customization?.surface === 'string' && !isDarkHex(customization.surface)) {
      surface = customization.surface;
    }
  }

  return {
    canvas,
    surface,
    surfaceAlt,
    border,
    ink,
    muted,
    subtle,
    accent: customization?.accent ?? theme.tokens.accent,
    accentInk: theme.tokens.accentInk,
    radius: customization?.radius ?? theme.tokens.radius,
  };
}

function buildThemePreviewPayload(
  theme: SiteThemeSummary,
  draft: SiteThemeCustomization,
): RVCMSThemePreviewPayload {
  const colorMode = draft.colorMode ?? theme.layout.colorMode;
  const colorScheme =
    colorMode === 'dark' ? 'dark' : colorMode === 'light' ? 'light' : 'light dark';
  const resolved = resolvePreviewTokens(theme, draft);
  const darkPalette = isDarkHex(theme.tokens.canvas)
    ? {
        canvas: theme.tokens.canvas,
        surface: theme.tokens.surface,
        surfaceAlt: theme.tokens.surfaceAlt,
        ink: theme.tokens.ink,
        muted: theme.tokens.muted,
        subtle: theme.tokens.subtle,
        border: theme.tokens.border,
      }
    : (PREVIEW_DARK_PALETTES[theme.category] ?? SAAS_PREVIEW_DARK);

  const customValues: Record<string, string | number | boolean> = {};
  for (const field of theme.settings ?? []) {
    if (field.defaultValue !== undefined) {
      customValues[field.key] = field.defaultValue;
    }
  }
  if (draft.customSettings) {
    Object.assign(customValues, draft.customSettings);
  }

  const effectiveMaxWidth =
    typeof customValues.readingWidth === 'string' &&
    READING_WIDTH_PX[customValues.readingWidth]
      ? READING_WIDTH_PX[customValues.readingWidth]!
      : theme.tokens.maxWidth;

  const cssVars: Record<string, string> = {
    '--rv-canvas': resolved.canvas,
    '--rv-surface': resolved.surface,
    '--rv-surface-alt': resolved.surfaceAlt,
    '--rv-ink': resolved.ink,
    '--rv-muted': resolved.muted,
    '--rv-subtle': resolved.subtle,
    '--rv-border': resolved.border,
    '--rv-accent': resolved.accent,
    '--rv-accent-ink': resolved.accentInk,
    '--rv-radius': `${Math.round(resolved.radius)}px`,
    '--rv-max-width': `${Math.round(effectiveMaxWidth)}px`,
    '--bg': resolved.canvas,
    '--site-bg': resolved.canvas,
    '--accent': resolved.accent,
    '--site-accent': resolved.accent,
    ...(colorMode === 'auto'
      ? {
          '--rv-dark-canvas': darkPalette.canvas,
          '--rv-dark-surface': darkPalette.surface,
          '--rv-dark-surface-alt': darkPalette.surfaceAlt,
          '--rv-dark-ink': darkPalette.ink,
          '--rv-dark-muted': darkPalette.muted,
          '--rv-dark-subtle': darkPalette.subtle,
          '--rv-dark-border': darkPalette.border,
        }
      : {}),
  };

  return {
    themeId: theme.id,
    colorMode,
    colorScheme,
    fontPairing: draft.fontPairing ?? theme.layout.fontPairing,
    headerStyle: draft.headerStyle ?? theme.layout.headerStyle,
    heroStyle: draft.heroStyle ?? theme.layout.heroStyle,
    cardStyle: draft.cardStyle ?? theme.layout.cardStyle,
    sectionLayout:
      draft.sectionLayout ?? theme.layout.sectionLayout ?? 'classic-grid',
    cssVars,
    uppercaseButtons: customValues.uppercaseButtons === true,
    gridOverlay: customValues.gridOverlay === true,
  };
}

function buildCustomizerPreviewUrl(
  path: '/' | '/posts',
  themeId: string,
  draft: SiteThemeCustomization,
  embedded: boolean,
): string {
  const params = new URLSearchParams();
  params.set('rvcms_theme', themeId);
  const serialized = JSON.stringify(draft);
  if (serialized.length > 2 && serialized.length <= 4096) {
    params.set('rvcms_theme_draft', serialized);
  }
  if (embedded) {
    params.set('rvcms_customizer', '1');
  }
  return `${path}?${params.toString()}`;
}

function ThemeMiniMockup({
  theme,
  customization,
  compact = false,
}: {
  theme: SiteThemeSummary;
  customization?: SiteThemeCustomization;
  compact?: boolean;
}) {
  const resolved = resolvePreviewTokens(theme, customization);
  const { canvas, surface, border, ink, muted, accent, accentInk, radius } = resolved;
  const heroStyle = customization?.heroStyle ?? theme.layout.heroStyle;
  const headerStyle = customization?.headerStyle ?? theme.layout.headerStyle;
  const cardStyle = customization?.cardStyle ?? theme.layout.cardStyle;
  const sectionLayout =
    customization?.sectionLayout ?? theme.layout.sectionLayout ?? 'classic-grid';

  const isSharp = cardStyle === 'sharp' || heroStyle === 'bold-brutalist';
  const heroRadius = isSharp ? 0 : Math.max(4, Math.min(radius, 12));
  const cardRadius = isSharp ? 0 : Math.max(2, Math.min(radius, 10));
  const borderWidth = isSharp ? 2 : 1;
  const isLeftAligned =
    heroStyle === 'split-showcase' ||
    heroStyle === 'bold-brutalist' ||
    heroStyle === 'minimal-prose' ||
    sectionLayout === 'corporate-split';

  const heroBg =
    heroStyle === 'editorial-grid'
      ? `radial-gradient(ellipse 80% 70% at 50% 0%, ${accent}2b, transparent 70%), radial-gradient(${border} 0.7px, transparent 0.7px)`
      : heroStyle === 'spotlight-dark'
        ? `radial-gradient(ellipse 80% 65% at 50% -10%, ${accent}55, transparent 70%), radial-gradient(ellipse 50% 50% at 90% 90%, #6366f130, transparent 70%)`
        : heroStyle === 'minimal-prose'
          ? 'transparent'
          : surface;

  return (
    <div
      className={compact ? 'h-32 w-full overflow-hidden rounded-lg p-3' : 'h-44 w-full overflow-hidden border-b border-border p-3.5'}
      style={{
        backgroundColor: canvas,
        color: ink,
        fontFamily:
          (customization?.fontPairing ?? theme.layout.fontPairing) === 'technical'
            ? 'ui-monospace, monospace'
            : (customization?.fontPairing ?? theme.layout.fontPairing) === 'modern'
              ? 'ui-sans-serif, system-ui, sans-serif'
              : 'Georgia, serif',
      }}
    >
      {/* Mini header */}
      <div
        className="mb-2.5 flex items-center gap-2"
        style={{
          padding:
            headerStyle === 'floating'
              ? '4px 10px'
              : headerStyle === 'swiss-bar'
                ? '4px 6px'
                : '0 0 8px 0',
          borderRadius: headerStyle === 'floating' ? 999 : 0,
          backgroundColor:
            headerStyle === 'floating' || headerStyle === 'swiss-bar'
              ? surface
              : 'transparent',
          border:
            headerStyle === 'floating'
              ? `1px solid ${border}`
              : headerStyle === 'swiss-bar'
                ? `2px solid ${border}`
                : 'none',
          borderBottom:
            headerStyle === 'swiss-bar'
              ? `2px solid ${border}`
              : `1px solid ${border}`,
          marginInline: headerStyle === 'floating' ? '6%' : 0,
          justifyContent: headerStyle === 'centered' ? 'center' : 'space-between',
        }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: accent }}
          />
          <span className="h-1.5 w-12 rounded-full" style={{ backgroundColor: ink }} />
        </div>
        {headerStyle !== 'centered' ? (
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-6 rounded-full" style={{ backgroundColor: muted, opacity: 0.55 }} />
            <span
              className="h-3.5 w-9"
              style={{
                backgroundColor: accent,
                borderRadius: isSharp ? 0 : 999,
              }}
            />
          </div>
        ) : null}
      </div>

      {/* Mini hero */}
      <div
        className="mb-2.5 px-3 py-2.5"
        style={{
          backgroundColor: heroStyle === 'minimal-prose' ? 'transparent' : surface,
          backgroundImage: heroBg,
          backgroundSize: heroStyle === 'editorial-grid' ? 'auto, 10px 10px' : 'auto',
          borderRadius: heroRadius,
          border:
            heroStyle === 'minimal-prose'
              ? 'none'
              : `${borderWidth}px solid ${border}`,
          borderBottom:
            heroStyle === 'minimal-prose' ? `1px solid ${border}` : `${borderWidth}px solid ${border}`,
          boxShadow: isSharp ? `3px 3px 0 ${border}` : undefined,
          textAlign: isLeftAligned ? 'left' : 'center',
        }}
      >
        <div
          className="mb-1 inline-block px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider"
          style={{
            color: accentInk,
            backgroundColor: accent,
            borderRadius: isSharp ? 0 : 999,
          }}
        >
          {theme.preview?.badge ?? theme.category}
        </div>
        <div
          className="truncate text-xs font-bold leading-tight"
          style={{ color: ink }}
        >
          {theme.preview?.headline ?? theme.name}
        </div>
        {!compact ? (
          <div
            className="mt-1.5 inline-block h-2 w-16"
            style={{
              backgroundColor: accent,
              borderRadius: isSharp ? 0 : 999,
            }}
          />
        ) : null}
      </div>

      {/* Mini cards reflecting sectionLayout */}
      {!compact ? (
        <div
          className={
            sectionLayout === 'single-column'
              ? 'grid grid-cols-1 gap-1'
              : sectionLayout === 'editorial-rows' || sectionLayout === 'corporate-split'
                ? 'grid grid-cols-2 gap-1.5'
                : sectionLayout === 'swiss-grid'
                  ? 'grid grid-cols-3 gap-0'
                  : 'grid grid-cols-3 gap-1.5'
          }
          style={
            sectionLayout === 'swiss-grid'
              ? { border: `2px solid ${border}` }
              : undefined
          }
        >
          {(sectionLayout === 'bento' || sectionLayout === 'single-column'
            ? [0, 1]
            : sectionLayout === 'editorial-rows' || sectionLayout === 'corporate-split'
              ? [0, 1]
              : [0, 1, 2]
          ).map((i) => (
            <div
              key={i}
              className={
                sectionLayout === 'bento' && i === 0 ? 'col-span-2 p-2' : 'p-2'
              }
              style={{
                backgroundColor:
                  cardStyle === 'minimal' || sectionLayout === 'editorial-rows'
                    ? 'transparent'
                    : cardStyle === 'glass'
                      ? `${surface}cc`
                      : surface,
                border:
                  cardStyle === 'minimal' || sectionLayout === 'editorial-rows'
                    ? 'none'
                    : `${sectionLayout === 'swiss-grid' ? 1 : borderWidth}px solid ${border}`,
                borderTop: `1px solid ${border}`,
                borderRadius:
                  sectionLayout === 'swiss-grid' || sectionLayout === 'editorial-rows'
                    ? 0
                    : cardRadius,
              }}
            >
              <div
                className="mb-1 h-1.5 w-4 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <div
                className="mb-1 h-1.5 w-full rounded-full"
                style={{ backgroundColor: ink, opacity: 0.78 }}
              />
              <div
                className="h-1 w-4/5 rounded-full"
                style={{ backgroundColor: muted, opacity: 0.45 }}
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ThemesView({ api }: ThemesViewProps) {
  const { message } = App.useApp();
  const { t } = useAdminUiPrefs();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [data, setData] = useState<SiteThemesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | SiteThemeCategory>('all');

  // Live preview modal state
  const [previewTheme, setPreviewTheme] = useState<SiteThemeSummary | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);

  // Customizer drawer state (WordPress-style Live Split Customizer)
  const [editingTheme, setEditingTheme] = useState<SiteThemeSummary | null>(null);
  const [draft, setDraft] = useState<SiteThemeCustomization>({});
  const [savingDraft, setSavingDraft] = useState(false);
  const [customizerViewport, setCustomizerViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [customizerPath, setCustomizerPath] = useState<'/' | '/posts'>('/');
  const [customizerReloadKey, setCustomizerReloadKey] = useState(0);
  const [customizerSyncReady, setCustomizerSyncReady] = useState(false);
  const [customizerIframeSrc, setCustomizerIframeSrc] = useState('');
  const customizerIframeRef = useRef<HTMLIFrameElement | null>(null);
  const draftRef = useRef<SiteThemeCustomization>({});
  draftRef.current = draft;

  const structuralSliceKey = useMemo(() => {
    if (!editingTheme) return '';
    const cs = draft.customSettings ?? {};
    return JSON.stringify({
      themeId: editingTheme.id,
      path: customizerPath,
      headerStyle: draft.headerStyle ?? editingTheme.layout.headerStyle,
      heroStyle: draft.heroStyle ?? editingTheme.layout.heroStyle,
      sectionLayout:
        draft.sectionLayout ?? editingTheme.layout.sectionLayout ?? 'classic-grid',
      announcementBar: cs.announcementBar ?? null,
      showHeroMeta: cs.showHeroMeta ?? null,
      showEyebrowLines: cs.showEyebrowLines ?? null,
      showTrustStrip: cs.showTrustStrip ?? null,
      compactNav: cs.compactNav ?? null,
      showGlowBackdrop: cs.showGlowBackdrop ?? null,
    });
  }, [
    customizerPath,
    draft.customSettings,
    draft.headerStyle,
    draft.heroStyle,
    draft.sectionLayout,
    editingTheme,
  ]);

  const lastStructuralKeyRef = useRef('');

  // Listen for handshake from the embedded Live Split Customizer iframe
  useEffect(() => {
    if (!editingTheme || typeof window === 'undefined') return;
    const origin = window.location.origin;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      if (event.source !== customizerIframeRef.current?.contentWindow) return;
      if (!isVisualEditingMessage(event.data)) return;
      if (event.data.type === 'rvcms:theme-preview-ready') {
        setCustomizerSyncReady(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [editingTheme]);

  // Instant 60 FPS token/mode sync via postMessage whenever draft changes
  useEffect(() => {
    if (!editingTheme || !customizerSyncReady || typeof window === 'undefined') {
      return;
    }
    const target = customizerIframeRef.current?.contentWindow;
    if (!target) return;
    const payload = buildThemePreviewPayload(editingTheme, draft);
    target.postMessage(
      { type: 'rvcms:theme-preview', payload },
      window.location.origin,
    );
  }, [customizerSyncReady, draft, editingTheme]);

  // Debounced iframe reload only when server-rendered structure changes
  useEffect(() => {
    if (!editingTheme || !structuralSliceKey) return;
    if (lastStructuralKeyRef.current === structuralSliceKey) return;
    const timer = window.setTimeout(() => {
      lastStructuralKeyRef.current = structuralSliceKey;
      setCustomizerSyncReady(false);
      setCustomizerIframeSrc(
        buildCustomizerPreviewUrl(customizerPath, editingTheme.id, draftRef.current, true),
      );
    }, 220);
    return () => window.clearTimeout(timer);
  }, [customizerPath, editingTheme, structuralSliceKey]);

  // Import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importActivate, setImportActivate] = useState(true);
  const [importing, setImporting] = useState(false);

  // AI Theme Designer state
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSiteThemes();
      setData(res);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load site themes',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void load();
    api
      .getAiStatus()
      .then((status) => {
        setAiConfigured(Boolean(status.configured));
        setAiModel(status.model ?? null);
      })
      .catch(() => {
        setAiConfigured(false);
      });
  }, [api, load]);

  const activeTheme = useMemo(
    () =>
      data?.themes.find((t) => t.id === data.activeThemeId) ??
      data?.themes[0] ??
      null,
    [data],
  );

  const filteredThemes = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.themes.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [category, data, search]);

  const openCustomizer = (theme: SiteThemeSummary) => {
    const existing = data?.customizationsByTheme[theme.id] ?? {};
    const initialDraft: SiteThemeCustomization = {
      ...existing,
      customSettings: existing.customSettings
        ? { ...existing.customSettings }
        : undefined,
    };
    const cs = initialDraft.customSettings ?? {};
    lastStructuralKeyRef.current = JSON.stringify({
      themeId: theme.id,
      path: '/',
      headerStyle: initialDraft.headerStyle ?? theme.layout.headerStyle,
      heroStyle: initialDraft.heroStyle ?? theme.layout.heroStyle,
      sectionLayout:
        initialDraft.sectionLayout ?? theme.layout.sectionLayout ?? 'classic-grid',
      announcementBar: cs.announcementBar ?? null,
      showHeroMeta: cs.showHeroMeta ?? null,
      showEyebrowLines: cs.showEyebrowLines ?? null,
      showTrustStrip: cs.showTrustStrip ?? null,
      compactNav: cs.compactNav ?? null,
      showGlowBackdrop: cs.showGlowBackdrop ?? null,
    });
    setDraft(initialDraft);
    setCustomizerPath('/');
    setCustomizerViewport('desktop');
    setCustomizerSyncReady(false);
    setCustomizerIframeSrc(buildCustomizerPreviewUrl('/', theme.id, initialDraft, true));
    setCustomizerReloadKey((k) => k + 1);
    setEditingTheme(theme);
  };

  const handleActivate = async (themeId: string) => {
    setActivatingId(themeId);
    try {
      const res = await api.updateSiteTheme({ activeThemeId: themeId });
      setData(res);
      message.success(
        `Activated theme "${res.themes.find((t) => t.id === themeId)?.name ?? themeId}"`,
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to activate theme',
      );
    } finally {
      setActivatingId(null);
    }
  };

  const handleSaveDraft = async (alsoActivate: boolean) => {
    if (!editingTheme) return;
    setSavingDraft(true);
    try {
      const res = await api.updateSiteTheme({
        ...(alsoActivate ? { activeThemeId: editingTheme.id } : {}),
        themeId: editingTheme.id,
        customization: draft,
      });
      setData(res);
      setEditingTheme(null);
      message.success(
        alsoActivate
          ? `Saved & activated "${editingTheme.name}"`
          : `Saved customization for "${editingTheme.name}"`,
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save customization',
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleResetTheme = async () => {
    if (!editingTheme) return;
    setSavingDraft(true);
    try {
      const res = await api.updateSiteTheme({
        themeId: editingTheme.id,
        resetCustomization: true,
      });
      setData(res);
      setDraft({});
      message.success(`Reset "${editingTheme.name}" to defaults`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to reset theme',
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleExportPreset = async () => {
    if (!data) return;
    try {
      const preset = await api.exportSiteThemePreset(data.activeThemeId);
      const blob = new Blob([JSON.stringify(preset, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rvcms-theme-${data.activeThemeId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      message.success(`Exported preset for "${data.activeThemeId}"`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to export preset',
      );
    }
  };

  const handleImportSubmit = async () => {
    setImporting(true);
    try {
      const parsed = JSON.parse(importText) as Record<string, unknown>;
      const res = await api.importSiteThemePreset({
        ...parsed,
        activate: importActivate,
      });
      setData(res);
      setImportOpen(false);
      setImportText('');
      message.success('Theme preset imported successfully');
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Invalid preset JSON payload',
      );
    } finally {
      setImporting(false);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 256 * 1024) {
      message.error('Theme preset JSON must be 256 KB or smaller.');
      return;
    }
    try {
      const text = await file.text();
      setImportText(text);
    } catch {
      message.error('Unable to read selected JSON file');
    }
  };

  const handleAiDesignSubmit = async () => {
    const trimmed = aiPrompt.trim();
    if (!trimmed) {
      message.warning('Describe your brand or visual style first.');
      return;
    }
    setAiGenerating(true);
    try {
      const res = await api.aiGenerateTheme({
        prompt: trimmed,
        currentThemeId: activeTheme?.id,
      });
      const target =
        data?.themes.find((t) => t.id === res.themeId) ?? activeTheme;
      if (!target) {
        throw new Error('Could not resolve target base theme.');
      }
      setDraft({
        ...res.customization,
        customSettings: res.customization.customSettings
          ? { ...res.customization.customSettings }
          : undefined,
      });
      setAiModalOpen(false);
      setEditingTheme(target);
      message.success(
        res.rationale
          ? `AI designed "${target.name}": ${res.rationale}`
          : `AI theme proposal ready — review & click Save / Activate.`,
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'AI theme generation failed',
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const localizedCategoryOptions = useMemo(
    () => [
      { label: t.themesCatAll, value: 'all' as const },
      { label: t.themesCatEditorial, value: 'editorial' as const },
      { label: t.themesCatSaas, value: 'saas' as const },
      { label: t.themesCatCommerce, value: 'commerce' as const },
      { label: t.themesCatCreative, value: 'creative' as const },
      { label: t.themesCatCorporate, value: 'corporate' as const },
      { label: t.themesCatBlog, value: 'blog' as const },
      { label: t.themesCatCustom, value: 'custom' as const },
    ],
    [t],
  );

  if (loading && !data) {
    return (
      <div className="flex min-h-[260px] items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  const activeCustomization = activeTheme
    ? data?.customizationsByTheme[activeTheme.id]
    : undefined;
  const activeTokens = activeTheme
    ? resolvePreviewTokens(activeTheme, activeCustomization)
    : null;
  const editingTokens = editingTheme
    ? resolvePreviewTokens(editingTheme, draft)
    : null;
  const activeIsCustomized = Boolean(
    activeCustomization && Object.keys(activeCustomization).length > 0,
  );

  const previewWidth =
    viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : '100%';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Typography.Title level={3} className="m-0">
            <SkinOutlined className="mr-2" />
            {t.themesTitle}
          </Typography.Title>
          <Typography.Text type="secondary">
            {t.themesSubtitle}
          </Typography.Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            {t.refresh}
          </Button>
          <Button
            icon={<ThunderboltOutlined />}
            onClick={() => {
              if (!aiConfigured) {
                message.info(
                  'Configure GEMINI_API_KEY or OPENAI_API_KEY to enable AI Theme Designer.',
                );
                return;
              }
              setAiModalOpen(true);
            }}
          >
            {t.themesAiDesigner}
          </Button>
          <Button
            icon={<ImportOutlined />}
            onClick={() => setImportOpen(true)}
          >
            {t.themesImportPreset}
          </Button>
          <Button
            icon={<DownloadOutlined />}
            onClick={() => void handleExportPreset()}
            disabled={!data}
          >
            {t.themesExportActive}
          </Button>
          {activeTheme ? (
            <Button
              type="primary"
              icon={<BgColorsOutlined />}
              onClick={() => openCustomizer(activeTheme)}
            >
              {t.themesCustomizeActive}
            </Button>
          ) : null}
        </Space>
      </div>

      {/* Active Theme Banner */}
      {activeTheme ? (
        <Card className="border-primary/40">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-44 shrink-0 overflow-hidden rounded-lg border border-border">
                <ThemeMiniMockup
                  theme={activeTheme}
                  customization={activeCustomization}
                  compact
                />
              </div>
              <div className="space-y-1.5">
                <Space size={6} wrap>
                  <Tag color="success" icon={<CheckCircleFilled />}>
                    {t.themesActiveTheme}
                  </Tag>
                  <Tag>{activeTheme.category}</Tag>
                  {activeIsCustomized ? <Tag color="blue">{t.themesCustomized}</Tag> : null}
                </Space>
                <Typography.Title level={4} className="m-0">
                  {activeTheme.name}
                </Typography.Title>
                <Typography.Paragraph
                  type="secondary"
                  className="mb-0 max-w-xl text-sm"
                >
                  {activeTheme.description}
                </Typography.Paragraph>
                <div className="flex items-center gap-1.5 pt-1">
                  {[
                    activeTokens?.canvas ?? activeTheme.tokens.canvas,
                    activeTokens?.surface ?? activeTheme.tokens.surface,
                    activeTokens?.accent ?? activeTheme.tokens.accent,
                    activeTokens?.ink ?? activeTheme.tokens.ink,
                  ].map((hex, i) => (
                    <span
                      key={i}
                      title={hex}
                      className="inline-block h-4 w-4 rounded-full border border-border"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <Typography.Text type="secondary" className="ml-2 font-mono text-xs">
                    {activeTheme.id}
                  </Typography.Text>
                </div>
              </div>
            </div>
            <Space wrap>
              <Button
                icon={<EyeOutlined />}
                onClick={() => {
                  setViewport('desktop');
                  setPreviewReloadKey((k) => k + 1);
                  setPreviewTheme(activeTheme);
                }}
              >
                {t.themesLivePreview}
              </Button>
              <Button
                type="primary"
                icon={<BgColorsOutlined />}
                onClick={() => openCustomizer(activeTheme)}
              >
                {t.themesCustomize}
              </Button>
            </Space>
          </div>
        </Card>
      ) : null}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={category}
          onChange={(val) => setCategory(val as 'all' | SiteThemeCategory)}
          options={localizedCategoryOptions}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t.themesSearchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-64"
        />
      </div>

      {/* Gallery Grid */}
      {filteredThemes.length === 0 ? (
        <Card>
          <Empty description={t.themesEmpty} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredThemes.map((theme) => {
            const isActive = data?.activeThemeId === theme.id;
            const custom = data?.customizationsByTheme[theme.id];
            const cardTokens = resolvePreviewTokens(theme, custom);
            const isCustomized = Boolean(custom && Object.keys(custom).length > 0);
            return (
              <Card
                key={theme.id}
                hoverable
                styles={{ body: { padding: 0 } }}
                className={
                  isActive
                    ? 'overflow-hidden border-2 border-primary'
                    : 'overflow-hidden'
                }
              >
                <ThemeMiniMockup theme={theme} customization={custom} />
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Typography.Text strong className="block truncate text-base">
                        {theme.name}
                      </Typography.Text>
                      <Typography.Text
                        type="secondary"
                        className="font-mono text-[11px]"
                      >
                        {theme.id}
                      </Typography.Text>
                    </div>
                    <Space size={4} wrap>
                      {isActive ? (
                        <Tag color="success" className="m-0">
                          {t.themesActive}
                        </Tag>
                      ) : null}
                      {isCustomized ? (
                        <Tag color="blue" className="m-0">
                          {t.themesCustom}
                        </Tag>
                      ) : null}
                      <Tag className="m-0">{theme.category}</Tag>
                    </Space>
                  </div>

                  <Typography.Paragraph
                    type="secondary"
                    ellipsis={{ rows: 2 }}
                    className="mb-0 min-h-[40px] text-xs leading-relaxed"
                  >
                    {theme.description}
                  </Typography.Paragraph>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      {[
                        cardTokens.canvas,
                        cardTokens.surface,
                        cardTokens.accent,
                        cardTokens.ink,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          title={hex}
                          className="inline-block h-3.5 w-3.5 rounded-full border border-border"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <Typography.Text type="secondary" className="text-[11px]">
                      {custom?.colorMode ?? theme.layout.colorMode} ·{' '}
                      {custom?.fontPairing ?? theme.layout.fontPairing}
                    </Typography.Text>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Button
                      size="small"
                      icon={<EyeOutlined />}
                      onClick={() => {
                        setViewport('desktop');
                        setPreviewReloadKey((k) => k + 1);
                        setPreviewTheme(theme);
                      }}
                    >
                      {t.themesPreview}
                    </Button>
                    <Button
                      size="small"
                      icon={<BgColorsOutlined />}
                      onClick={() => openCustomizer(theme)}
                    >
                      {t.themesCustomize}
                    </Button>
                    {!isActive ? (
                      <Button
                        size="small"
                        type="primary"
                        loading={activatingId === theme.id}
                        onClick={() => void handleActivate(theme.id)}
                        className="ml-auto"
                      >
                        {t.themesActivate}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Live Preview Modal */}
      <Modal
        open={Boolean(previewTheme)}
        onCancel={() => setPreviewTheme(null)}
        footer={null}
        width="min(1220px, 95vw)"
        destroyOnHidden
        title={
          previewTheme ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
              <Space size={8} wrap>
                <Typography.Text strong>
                  {t.themesPreview}: {previewTheme.name}
                </Typography.Text>
                <Tag>{previewTheme.category}</Tag>
                {data?.activeThemeId === previewTheme.id ? (
                  <Tag color="success">{t.themesActive}</Tag>
                ) : null}
              </Space>
              <Space size={8} wrap>
                <Segmented
                  size="small"
                  value={viewport}
                  onChange={(v) => setViewport(v as 'desktop' | 'tablet' | 'mobile')}
                  options={[
                    { label: t.themesDesktop, value: 'desktop' },
                    { label: t.themesTablet, value: 'tablet' },
                    { label: t.themesMobile, value: 'mobile' },
                  ]}
                />
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  onClick={() => setPreviewReloadKey((k) => k + 1)}
                />
                <Button
                  size="small"
                  href={`/?rvcms_theme=${encodeURIComponent(previewTheme.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.themesOpenTab}
                </Button>
                {data?.activeThemeId !== previewTheme.id ? (
                  <Button
                    size="small"
                    type="primary"
                    loading={activatingId === previewTheme.id}
                    onClick={async () => {
                      await handleActivate(previewTheme.id);
                      setPreviewReloadKey((k) => k + 1);
                    }}
                  >
                    {t.themesActivateThemeBtn}
                  </Button>
                ) : null}
              </Space>
            </div>
          ) : null
        }
      >
        {previewTheme ? (
          <div className="flex justify-center overflow-auto rounded-lg border border-border bg-canvas p-3">
            <iframe
              key={`${previewTheme.id}-${previewReloadKey}`}
              src={`/?rvcms_theme=${encodeURIComponent(previewTheme.id)}`}
              title={`Theme preview: ${previewTheme.name}`}
              style={{ width: previewWidth, height: '68vh' }}
              className="rounded-md border border-border bg-white shadow-sm transition-all"
            />
          </div>
        ) : null}
      </Modal>

      {/* WordPress-Style Live Split Customizer Drawer */}
      <Drawer
        open={Boolean(editingTheme)}
        onClose={() => setEditingTheme(null)}
        title={
          editingTheme
            ? `${t.themesCustomizerTitle}: ${editingTheme.name}`
            : t.themesCustomize
        }
        size="min(1440px, 96vw)"
        styles={{ body: { padding: 0, overflow: 'hidden' } }}
        extra={
          editingTheme ? (
            <Popconfirm
              title="Reset this theme to its default tokens & layout?"
              onConfirm={() => void handleResetTheme()}
            >
              <Button size="small" icon={<UndoOutlined />} disabled={savingDraft}>
                {t.themesReset}
              </Button>
            </Popconfirm>
          ) : null
        }
        footer={
          editingTheme ? (
            <div className="flex items-center justify-end gap-2">
              <Button onClick={() => setEditingTheme(null)}>{t.themesCancel}</Button>
              {data?.activeThemeId !== editingTheme.id ? (
                <Button
                  loading={savingDraft}
                  onClick={() => void handleSaveDraft(false)}
                >
                  {t.themesSaveDraft}
                </Button>
              ) : null}
              <Button
                type="primary"
                loading={savingDraft}
                onClick={() =>
                  void handleSaveDraft(data?.activeThemeId !== editingTheme.id)
                }
              >
                {data?.activeThemeId !== editingTheme.id
                  ? t.themesActivateAndSave
                  : t.themesSaveAndApply}
              </Button>
            </div>
          ) : null
        }
      >
        {editingTheme ? (
          <div className="flex h-full flex-col lg:flex-row">
            {/* Left Controls Pane */}
            <div className="w-full shrink-0 space-y-5 overflow-y-auto border-b border-border p-5 lg:w-[390px] lg:border-b-0 lg:border-r">
              <div className="lg:hidden">
                <ThemeMiniMockup
                  theme={editingTheme}
                  customization={draft}
                  compact
                />
              </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesPrimaryAccent}
                </Typography.Text>
                <ColorPicker
                  showText
                  value={draft.accent ?? editingTheme.tokens.accent}
                  onChange={(c) =>
                    setDraft((prev) => ({
                      ...prev,
                      accent: extractHex(c, editingTheme.tokens.accent),
                    }))
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesCanvas}
                </Typography.Text>
                <ColorPicker
                  showText
                  value={editingTokens?.canvas ?? editingTheme.tokens.canvas}
                  onChange={(c) =>
                    setDraft((prev) => ({
                      ...prev,
                      canvas: extractHex(c, editingTheme.tokens.canvas),
                    }))
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesSurface}
                </Typography.Text>
                <ColorPicker
                  showText
                  value={editingTokens?.surface ?? editingTheme.tokens.surface}
                  onChange={(c) =>
                    setDraft((prev) => ({
                      ...prev,
                      surface: extractHex(c, editingTheme.tokens.surface),
                    }))
                  }
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <Typography.Text className="text-xs font-medium">
                  {t.themesCornerRadius}
                </Typography.Text>
                <Typography.Text type="secondary" className="font-mono text-xs">
                  {draft.radius ?? editingTheme.tokens.radius}px
                </Typography.Text>
              </div>
              <Slider
                min={0}
                max={32}
                value={draft.radius ?? editingTheme.tokens.radius}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, radius: val }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesFontPairing}
                </Typography.Text>
                <Select
                  className="w-full"
                  value={draft.fontPairing ?? editingTheme.layout.fontPairing}
                  options={FONT_PAIRING_OPTIONS}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, fontPairing: val }))
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesColorMode}
                </Typography.Text>
                <Select
                  className="w-full"
                  value={draft.colorMode ?? editingTheme.layout.colorMode}
                  options={COLOR_MODE_OPTIONS}
                  onChange={(val) =>
                    setDraft((prev) => {
                      const next: SiteThemeCustomization = {
                        ...prev,
                        colorMode: val,
                      };
                      if (val === 'dark') {
                        if (typeof prev.canvas === 'string' && !isDarkHex(prev.canvas)) {
                          next.canvas = null;
                        }
                        if (typeof prev.surface === 'string' && !isDarkHex(prev.surface)) {
                          next.surface = null;
                        }
                      } else {
                        if (typeof prev.canvas === 'string' && isDarkHex(prev.canvas)) {
                          next.canvas = null;
                        }
                        if (typeof prev.surface === 'string' && isDarkHex(prev.surface)) {
                          next.surface = null;
                        }
                      }
                      return next;
                    })
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesHeaderStyle}
                </Typography.Text>
                <Select
                  className="w-full"
                  value={draft.headerStyle ?? editingTheme.layout.headerStyle}
                  options={HEADER_STYLE_OPTIONS}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, headerStyle: val }))
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  {t.themesCardStyle}
                </Typography.Text>
                <Select
                  className="w-full"
                  value={draft.cardStyle ?? editingTheme.layout.cardStyle}
                  options={CARD_STYLE_OPTIONS}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, cardStyle: val }))
                  }
                />
              </div>
            </div>

            <div>
              <Typography.Text className="mb-1 block text-xs font-medium">
                {t.themesHeroLayout}
              </Typography.Text>
              <Select
                className="w-full"
                value={draft.heroStyle ?? editingTheme.layout.heroStyle}
                options={HERO_STYLE_OPTIONS}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, heroStyle: val }))
                }
              />
            </div>

            <div>
              <Typography.Text className="mb-1 block text-xs font-medium">
                {t.themesSectionLayout}
              </Typography.Text>
              <Select
                className="w-full"
                value={
                  draft.sectionLayout ??
                  editingTheme.layout.sectionLayout ??
                  'classic-grid'
                }
                options={SECTION_LAYOUT_OPTIONS}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, sectionLayout: val }))
                }
              />
            </div>

            {editingTheme.settings && editingTheme.settings.length > 0 ? (
              <div className="space-y-3 border-t border-border pt-4">
                <Typography.Text strong className="block text-sm">
                  {t.themesSettingsTitle}
                </Typography.Text>
                {editingTheme.settings.map((setting) => {
                  const currentValue =
                    draft.customSettings?.[setting.key] ?? setting.defaultValue;
                  const setCustom = (val: string | number | boolean) =>
                    setDraft((prev) => ({
                      ...prev,
                      customSettings: {
                        ...(prev.customSettings ?? {}),
                        [setting.key]: val,
                      },
                    }));

                  return (
                    <div key={setting.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Typography.Text className="text-xs font-medium">
                          {setting.label}
                        </Typography.Text>
                        {setting.type === 'boolean' ? (
                          <Switch
                            checked={Boolean(currentValue)}
                            onChange={(checked) => setCustom(checked)}
                          />
                        ) : null}
                      </div>
                      {setting.description ? (
                        <Typography.Text
                          type="secondary"
                          className="block text-[11px]"
                        >
                          {setting.description}
                        </Typography.Text>
                      ) : null}
                      {setting.type === 'text' ? (
                        <Input
                          value={String(currentValue ?? '')}
                          onChange={(e) => setCustom(e.target.value)}
                          placeholder={setting.label}
                        />
                      ) : setting.type === 'select' ? (
                        <Select
                          className="w-full"
                          value={String(currentValue ?? '')}
                          options={setting.options ?? []}
                          onChange={(val) => setCustom(val)}
                        />
                      ) : setting.type === 'color' ? (
                        <ColorPicker
                          showText
                          value={String(currentValue ?? '#0f766e')}
                          onChange={(c) => setCustom(extractHex(c, '#0f766e'))}
                        />
                      ) : setting.type === 'number' ? (
                        <InputNumber
                          className="w-full"
                          min={setting.min}
                          max={setting.max}
                          value={
                            typeof currentValue === 'number'
                              ? currentValue
                              : undefined
                          }
                          onChange={(val) => {
                            if (typeof val === 'number') setCustom(val);
                          }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
            </div>

            {/* Right Live Preview Pane */}
            <div className="flex min-h-[420px] min-w-0 flex-1 flex-col bg-canvas">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
                <Space size={8} wrap>
                  <Tag
                    color={customizerSyncReady ? 'success' : 'warning'}
                    className="m-0"
                  >
                    {customizerSyncReady ? t.themesLiveSync : t.themesConnecting}
                  </Tag>
                  <Segmented
                    size="small"
                    value={customizerPath}
                    onChange={(val) => setCustomizerPath(val as '/' | '/posts')}
                    options={[
                      { label: t.themesHomeRoute, value: '/' },
                      { label: t.themesBlogRoute, value: '/posts' },
                    ]}
                  />
                </Space>
                <Space size={8} wrap>
                  <Segmented
                    size="small"
                    value={customizerViewport}
                    onChange={(val) =>
                      setCustomizerViewport(val as 'desktop' | 'tablet' | 'mobile')
                    }
                    options={[
                      { label: t.themesDesktop, value: 'desktop' },
                      { label: t.themesTablet, value: 'tablet' },
                      { label: t.themesMobile, value: 'mobile' },
                    ]}
                  />
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    onClick={() => {
                      setCustomizerSyncReady(false);
                      setCustomizerIframeSrc(
                        buildCustomizerPreviewUrl(
                          customizerPath,
                          editingTheme.id,
                          draft,
                          true,
                        ),
                      );
                      setCustomizerReloadKey((k) => k + 1);
                    }}
                  />
                  <Button
                    size="small"
                    href={buildCustomizerPreviewUrl(
                      customizerPath,
                      editingTheme.id,
                      draft,
                      false,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t.themesOpenTab}
                  </Button>
                </Space>
              </div>

              <div className="flex flex-1 justify-center overflow-auto p-3 sm:p-4">
                {customizerIframeSrc ? (
                  <iframe
                    ref={customizerIframeRef}
                    key={`${customizerIframeSrc}-${customizerReloadKey}`}
                    src={customizerIframeSrc}
                    title={`Live theme customizer preview: ${editingTheme.name}`}
                    style={{
                      width:
                        customizerViewport === 'mobile'
                          ? 390
                          : customizerViewport === 'tablet'
                            ? 768
                            : '100%',
                      height: '100%',
                      minHeight: 420,
                    }}
                    className="rounded-lg border border-border bg-white shadow-sm transition-all"
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Import Preset Modal */}
      <Modal
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        title={t.themesImportTitle}
        okText={t.themesImportOk}
        confirmLoading={importing}
        onOk={() => void handleImportSubmit()}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            title={t.themesImportInfo}
          />
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <Button
              size="small"
              icon={<ImportOutlined />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t.themesImportChooseFile}
            </Button>
          </div>
          <Input.TextArea
            rows={8}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder='{"version": 1, "themeId": "saas-obsidian", "customization": {"accent": "#6366f1"}}'
            className="font-mono text-xs"
          />
          <div className="flex items-center justify-between">
            <Typography.Text className="text-xs">
              {t.themesImportActivateLabel}
            </Typography.Text>
            <Switch checked={importActivate} onChange={setImportActivate} />
          </div>
        </div>
      </Modal>

      {/* AI Theme Designer Modal */}
      <Modal
        open={aiModalOpen}
        onCancel={() => setAiModalOpen(false)}
        title={
          <Space>
            <ThunderboltOutlined />
            <span>{t.themesAiModalTitle}</span>
            {aiModel ? <Tag className="m-0 font-mono text-[10px]">{aiModel}</Tag> : null}
          </Space>
        }
        okText={t.themesAiGenerate}
        confirmLoading={aiGenerating}
        onOk={() => void handleAiDesignSubmit()}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            title={t.themesAiInfo}
          />
          <div className="flex flex-wrap gap-1.5">
            {[
              'Warm minimalist Japanese coffee roaster',
              'Dark futuristic AI developer platform',
              'Bold Swiss brutalist design agency',
              'Clean trustworthy B2B enterprise SaaS',
            ].map((preset) => (
              <Button
                key={preset}
                size="small"
                onClick={() => setAiPrompt(preset)}
              >
                {preset}
              </Button>
            ))}
          </div>
          <Input.TextArea
            rows={4}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g. Modern Indonesian fashion boutique with warm cream canvas, terracotta accent, serif headings, and editorial split layout..."
          />
        </div>
      </Modal>
    </div>
  );
}
