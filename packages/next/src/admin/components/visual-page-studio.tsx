'use client';

import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowUpOutlined,
  BgColorsOutlined,
  CheckCircleFilled,
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  DesktopOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  FormOutlined,
  HolderOutlined,
  LayoutOutlined,
  MobileOutlined,
  PlusOutlined,
  ControlOutlined,
  RobotOutlined,
  SaveOutlined,
  TabletOutlined,
  ThunderboltOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type {
  AiContentTone,
  BlockDefinition,
  BlocksField,
  FieldDefinition,
  MenuItemNode,
  ResolvedLocalizationConfig,
  SchemaCollectionSummary,
  SiteThemeCardStyle,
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
  ColorPicker,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Slider,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RVCMSBlockRenderer } from '../../themes/block-renderer.js';
import {
  isDarkHex,
  resolveClientSiteTheme,
  safeThemeHref,
  sanitizeBlockStyle,
  type RVCMSBlockStyle,
} from '../../themes/pure.js';
import {
  RVCMSThemeShell,
  type RVCMSThemeNavLink,
} from '../../themes/theme-shell.js';
import { useAdminUiPrefs } from '../lib/admin-ui-prefs.js';
import type { RVCMSApiClient, SiteThemesResponse } from '../lib/api-client.js';
import {
  buildDefaultBlockData,
  STUDIO_STYLE_SWATCHES,
  summarizeBlockTitle,
} from '../lib/studio-block-defaults.js';
import {
  FieldRenderer,
  type CustomFieldRegistry,
} from './field-renderer.js';
import { MediaPickerModal } from './media-picker-modal.js';

export interface VisualPageStudioProps {
  api: RVCMSApiClient;
  collection: SchemaCollectionSummary;
  collections?: SchemaCollectionSummary[];
  blocksField: BlocksField;
  values: Record<string, unknown>;
  errors: Record<string, string>;
  metaStatus?: string;
  scheduledPublishAt?: string | null;
  dirty: boolean;
  saving: boolean;
  canEdit: boolean;
  aiEnabled: boolean;
  supportsPresign: boolean;
  customFields?: CustomFieldRegistry;
  localization?: ResolvedLocalizationConfig | null;
  activeLocale: string;
  onLocaleChange?: (locale: string) => void;
  previewUrl: string | null;
  onFieldChange: (field: FieldDefinition, value: unknown) => void;
  onSave: (statusOverride?: 'draft' | 'published') => Promise<void>;
  onBack: () => void;
  onSwitchToForm: () => void;
  onOpenAiBlocks: () => void;
}

function extractHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object' && 'toHexString' in value) {
    const fn = (value as { toHexString?: () => string }).toHexString;
    if (typeof fn === 'function') return fn.call(value);
  }
  return fallback;
}

function flattenMenuNodes(
  nodes: MenuItemNode[],
  out: RVCMSThemeNavLink[],
): void {
  for (const item of nodes) {
    if (item.type === 'group') {
      if (Array.isArray(item.children) && item.children.length > 0) {
        flattenMenuNodes(item.children, out);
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
      flattenMenuNodes(item.children, out);
    }
  }
}

function getBlockGlyph(type: string): string {
  switch (type) {
    case 'hero':
      return 'H';
    case 'features':
      return 'F';
    case 'stats':
      return '%';
    case 'split':
      return '◧';
    case 'testimonials':
      return '“';
    case 'richtext':
      return 'T';
    case 'pricing':
      return '$';
    case 'posts':
      return '¶';
    case 'gallery':
      return '⊞';
    case 'faq':
      return '?';
    case 'form':
      return '✉';
    case 'cta':
      return '→';
    default:
      return '◆';
  }
}

const FONT_PAIRING_OPTIONS: Array<{ label: string; value: SiteThemeFontPairing }> = [
  { label: 'Editorial Serif', value: 'editorial' },
  { label: 'Modern Geometric', value: 'modern' },
  { label: 'Technical Mono', value: 'technical' },
  { label: 'Classic Book', value: 'classic' },
];

const COLOR_MODE_OPTIONS: Array<{ label: string; value: SiteThemeColorMode }> = [
  { label: 'Auto', value: 'auto' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

const HEADER_STYLE_OPTIONS: Array<{ label: string; value: SiteThemeHeaderStyle }> = [
  { label: 'Sticky Bar', value: 'sticky' },
  { label: 'Floating Pill', value: 'floating' },
  { label: 'Centered Brand', value: 'centered' },
  { label: 'Swiss Bar', value: 'swiss-bar' },
  { label: 'Minimal Line', value: 'minimal' },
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
  { label: 'Sharp', value: 'sharp' },
  { label: 'Bordered', value: 'bordered' },
  { label: 'Minimal', value: 'minimal' },
];

const SECTION_LAYOUT_OPTIONS: Array<{
  label: string;
  value: SiteThemeSectionLayout;
}> = [
  { label: 'Classic 3-Col', value: 'classic-grid' },
  { label: 'Bento Grid', value: 'bento' },
  { label: 'Editorial Rows', value: 'editorial-rows' },
  { label: 'Swiss Grid', value: 'swiss-grid' },
  { label: 'Corporate Split', value: 'corporate-split' },
  { label: 'Single Column', value: 'single-column' },
];

function normalizeCustomizationForDiff(
  c: SiteThemeCustomization | undefined,
): string {
  if (!c || typeof c !== 'object') return '{}';
  const cleaned: Record<string, unknown> = {};
  for (const key of Object.keys(c).sort()) {
    const val = (c as Record<string, unknown>)[key];
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'object' && !Array.isArray(val)) {
      const sub: Record<string, unknown> = {};
      for (const sk of Object.keys(val as Record<string, unknown>).sort()) {
        const sv = (val as Record<string, unknown>)[sk];
        if (sv !== undefined && sv !== null && sv !== '') sub[sk] = sv;
      }
      if (Object.keys(sub).length > 0) cleaned[key] = sub;
      continue;
    }
    cleaned[key] = val;
  }
  return JSON.stringify(cleaned);
}

function pickLocalizedString(
  raw: unknown,
  activeLocale: string,
  defaultLocale: string,
  localeSet: ReadonlySet<string>,
): string {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const keys = Object.keys(rec);
    if (keys.length > 0 && keys.every((k) => localeSet.has(k))) {
      const picked = rec[activeLocale] ?? rec[defaultLocale] ?? rec[keys[0]!];
      return typeof picked === 'string' ? picked : '';
    }
  }
  return '';
}

export function VisualPageStudio({
  api,
  collection,
  collections,
  blocksField,
  values,
  errors,
  metaStatus,
  scheduledPublishAt,
  dirty,
  saving,
  canEdit,
  aiEnabled,
  supportsPresign,
  customFields,
  localization,
  activeLocale,
  onLocaleChange,
  previewUrl,
  onFieldChange,
  onSave,
  onBack,
  onSwitchToForm,
  onOpenAiBlocks,
}: VisualPageStudioProps) {
  const { message } = App.useApp();
  const { locale, t } = useAdminUiPrefs();

  const [leftTab, setLeftTab] = useState<'sections' | 'theme'>('sections');
  const [inspectorTab, setInspectorTab] = useState<'content' | 'style' | 'ai'>('content');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showLeftPanel, setShowLeftPanel] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 900,
  );
  const [showRightPanel, setShowRightPanel] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1180,
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [insertModalIndex, setInsertModalIndex] = useState<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Live preview context (site_settings, frontend menu, published posts, themes)
  const [studioLoading, setStudioLoading] = useState(true);
  const [siteSettings, setSiteSettings] = useState<Record<string, unknown>>({});
  const [navLinks, setNavLinks] = useState<RVCMSThemeNavLink[]>([]);
  const [posts, setPosts] = useState<Array<Record<string, unknown>>>([]);
  const [themesData, setThemesData] = useState<SiteThemesResponse | null>(null);
  const [pendingThemeId, setPendingThemeId] = useState<string | null>(null);
  const [pendingCustomizations, setPendingCustomizations] = useState<
    Record<string, SiteThemeCustomization>
  >({});
  const [savingTheme, setSavingTheme] = useState(false);

  const prevWidthRef = useRef<number>(
    typeof window === 'undefined' ? 1440 : window.innerWidth,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const next = window.innerWidth;
      const prev = prevWidthRef.current;
      prevWidthRef.current = next;
      if (prev >= 1100 && next < 1100) {
        if (selectedIndex !== null) {
          setShowLeftPanel(false);
        } else {
          setShowRightPanel(false);
        }
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [selectedIndex]);

  const themeDirty = useMemo(() => {
    if (!themesData) return false;
    const effectiveActive = pendingThemeId ?? themesData.activeThemeId;
    if (effectiveActive !== themesData.activeThemeId) return true;
    const themeKeys = new Set([
      ...Object.keys(themesData.customizationsByTheme ?? {}),
      ...Object.keys(pendingCustomizations ?? {}),
    ]);
    for (const tid of themeKeys) {
      const savedNorm = normalizeCustomizationForDiff(
        themesData.customizationsByTheme?.[tid],
      );
      const pendingNorm = normalizeCustomizationForDiff(
        pendingCustomizations?.[tid],
      );
      if (savedNorm !== pendingNorm) return true;
    }
    return false;
  }, [pendingCustomizations, pendingThemeId, themesData]);

  // AI Theme Designer modal inside Studio
  const [aiThemeOpen, setAiThemeOpen] = useState(false);
  const [aiThemePrompt, setAiThemePrompt] = useState('');
  const [aiThemeBusy, setAiThemeBusy] = useState(false);
  // Contextual AI Copilot per section
  const [aiSectionPrompt, setAiSectionPrompt] = useState('');
  const [aiSectionTone, setAiSectionTone] = useState<AiContentTone>('editorial');
  const [aiSectionBusy, setAiSectionBusy] = useState(false);
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null);
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    index: number;
    block: Record<string, unknown>;
  } | null>(null);
  const [aiInsertPrompt, setAiInsertPrompt] = useState('');
  const [aiInsertBusy, setAiInsertBusy] = useState(false);
  const [mediaPickTarget, setMediaPickTarget] = useState<{
    blockIndex: number;
    fieldKey: string;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAiLastSummary(null);
    setAiUndoSnapshot(null);
  }, [selectedIndex]);

  useEffect(() => {
    if ((!aiEnabled || !canEdit) && inspectorTab === 'ai') {
      setInspectorTab('content');
    }
  }, [aiEnabled, canEdit, inspectorTab]);

  const titleField = useMemo(
    () =>
      collection.fields.find(
        (f) => f.name === (collection.admin?.useAsTitle ?? 'title'),
      ) ?? collection.fields.find((f) => f.name === 'title' || f.name === 'name'),
    [collection.admin?.useAsTitle, collection.fields],
  );
  const slugField = useMemo(
    () => collection.fields.find((f) => f.type === 'slug'),
    [collection.fields],
  );
  const excerptField = useMemo(
    () =>
      collection.fields.find(
        (f) => f.name === 'excerpt' || f.name === 'description' || f.name === 'summary',
      ),
    [collection.fields],
  );
  const themeOverrideField = useMemo(
    () => collection.fields.find((f) => f.name === 'themeOverride'),
    [collection.fields],
  );

  const [themeScope, setThemeScope] = useState<'global' | 'page'>(() =>
    themeOverrideField &&
    typeof values.themeOverride === 'string' &&
    values.themeOverride.trim()
      ? 'page'
      : 'global',
  );

  const hasLocalizedFields = Boolean(
    localization && localization.locales.length > 0,
  );
  const defaultLocale = localization?.defaultLocale ?? 'en';
  const localeSet = useMemo(() => {
    const set = new Set<string>(['en', 'id']);
    if (localization?.locales) {
      for (const l of localization.locales) set.add(l.code);
    }
    return set;
  }, [localization]);

  const unwrapLocalized = useCallback(
    (field: FieldDefinition | undefined, rawVal: unknown): unknown => {
      if (!hasLocalizedFields || !field?.localized) return rawVal;
      if (
        rawVal &&
        typeof rawVal === 'object' &&
        !Array.isArray(rawVal)
      ) {
        const rec = rawVal as Record<string, unknown>;
        const keys = Object.keys(rec);
        if (keys.length === 0 || keys.every((k) => localeSet.has(k))) {
          return rec[activeLocale] ?? rec[defaultLocale];
        }
      }
      return rawVal;
    },
    [activeLocale, defaultLocale, hasLocalizedFields, localeSet],
  );

  const blocks = useMemo<Array<Record<string, unknown>>>(() => {
    const raw = unwrapLocalized(blocksField, values[blocksField.name]);
    return Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : [];
  }, [blocksField, unwrapLocalized, values]);

  const blockDefMap = useMemo(() => {
    const map = new Map<string, BlockDefinition>();
    for (const def of blocksField.blocks) {
      map.set(def.type, def);
    }
    return map;
  }, [blocksField.blocks]);

  // Fetch real site context so the Studio canvas matches the live site 1:1
  useEffect(() => {
    let cancelled = false;
    setStudioLoading(true);
    Promise.all([
      api.getGlobal('site_settings').catch(() => ({})),
      api
        .listDocs('posts', {
          status: 'published',
          limit: 12,
          sort: '-createdAt',
          ...(hasLocalizedFields ? { locale: activeLocale } : {}),
        })
        .catch(() => ({ docs: [] })),
      api.listMenus().catch(() => ({ docs: [] })),
      api.getSiteThemes().catch(() => null),
    ])
      .then(([settings, postsRes, menusRes, themesRes]) => {
        if (cancelled) return;
        setSiteSettings(settings ?? {});
        setPosts((postsRes?.docs ?? []) as Array<Record<string, unknown>>);
        const frontendMenu = (menusRes?.docs ?? []).find(
          (m) => m.location === 'frontend' && m.active !== false,
        );
        if (frontendMenu && Array.isArray(frontendMenu.items)) {
          const parsed: RVCMSThemeNavLink[] = [];
          flattenMenuNodes(frontendMenu.items as MenuItemNode[], parsed);
          setNavLinks(parsed);
        }
        if (themesRes) {
          setThemesData(themesRes);
          setPendingThemeId(themesRes.activeThemeId);
          setPendingCustomizations({ ...themesRes.customizationsByTheme });
        }
      })
      .finally(() => {
        if (!cancelled) setStudioLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, activeLocale, hasLocalizedFields]);

  // Keep selection in bounds when blocks shrink
  useEffect(() => {
    if (selectedIndex !== null && selectedIndex >= blocks.length) {
      setSelectedIndex(blocks.length > 0 ? blocks.length - 1 : null);
    }
  }, [blocks.length, selectedIndex]);

  const effectiveThemeId = useMemo(() => {
    if (
      themeScope === 'page' &&
      themeOverrideField &&
      typeof values.themeOverride === 'string' &&
      values.themeOverride.trim()
    ) {
      return values.themeOverride.trim();
    }
    return (
      pendingThemeId ??
      themesData?.activeThemeId ??
      themesData?.themes[0]?.id ??
      'editorial-paper'
    );
  }, [
    pendingThemeId,
    themeOverrideField,
    themeScope,
    themesData,
    values.themeOverride,
  ]);

  const activeThemeSummary: SiteThemeSummary | null = useMemo(() => {
    if (!themesData || themesData.themes.length === 0) return null;
    return (
      themesData.themes.find((item) => item.id === effectiveThemeId) ??
      themesData.themes[0] ??
      null
    );
  }, [effectiveThemeId, themesData]);

  const activeCustomization: SiteThemeCustomization = useMemo(() => {
    if (!activeThemeSummary) return {};
    return pendingCustomizations[activeThemeSummary.id] ?? {};
  }, [activeThemeSummary, pendingCustomizations]);

  const resolvedTheme = useMemo(() => {
    if (!activeThemeSummary) return null;
    return resolveClientSiteTheme(activeThemeSummary, activeCustomization, false);
  }, [activeCustomization, activeThemeSummary]);

  const commitBlocks = useCallback(
    (next: Array<Record<string, unknown>>) => {
      onFieldChange(blocksField, next);
    },
    [blocksField, onFieldChange],
  );

  const selectAndScrollBlock = useCallback((index: number) => {
    setSelectedIndex(index);
    setInspectorTab('content');
    setShowRightPanel(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
      setShowLeftPanel(false);
    }
    requestAnimationFrame(() => {
      const target = canvasRef.current?.querySelector<HTMLElement>(
        `[data-studio-block-index="${index}"]`,
      );
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const handleInsertBlock = (blockDef: BlockDefinition, atIndex: number) => {
    const newBlock = buildDefaultBlockData(blockDef, locale);
    const next = [...blocks];
    next.splice(atIndex, 0, newBlock);
    commitBlocks(next);
    setInsertModalIndex(null);
    setLeftTab('sections');
    selectAndScrollBlock(atIndex);
  };

  const handleDuplicateBlock = (index: number) => {
    const target = blocks[index];
    if (!target) return;
    let clone: Record<string, unknown>;
    try {
      clone = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
    } catch {
      clone = { ...target };
    }
    const next = [...blocks];
    next.splice(index + 1, 0, clone);
    commitBlocks(next);
    selectAndScrollBlock(index + 1);
  };

  const handleDeleteBlock = (index: number) => {
    const next = blocks.filter((_, i) => i !== index);
    commitBlocks(next);
    if (selectedIndex === index) {
      setSelectedIndex(next.length > 0 ? Math.min(index, next.length - 1) : null);
    } else if (selectedIndex !== null && selectedIndex > index) {
      setSelectedIndex(selectedIndex - 1);
    }
  };

  const handleMoveBlock = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    const next = [...blocks];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    commitBlocks(next);
    if (selectedIndex === from) {
      setSelectedIndex(to);
    } else if (selectedIndex !== null) {
      if (from < selectedIndex && to >= selectedIndex) {
        setSelectedIndex(selectedIndex - 1);
      } else if (from > selectedIndex && to <= selectedIndex) {
        setSelectedIndex(selectedIndex + 1);
      }
    }
  };

  const handleToggleHidden = (index: number) => {
    const target = blocks[index];
    if (!target) return;
    const curStyle = sanitizeBlockStyle(target._style) ?? {};
    const nextStyle: RVCMSBlockStyle = {
      ...curStyle,
      hidden: curStyle.hidden ? undefined : true,
    };
    const cleaned = sanitizeBlockStyle(nextStyle);
    const next = [...blocks];
    next[index] = cleaned
      ? { ...target, _style: cleaned }
      : Object.fromEntries(
          Object.entries(target).filter(([k]) => k !== '_style'),
        );
    commitBlocks(next);
  };

  const handleUpdateBlockField = (index: number, key: string, val: unknown) => {
    const target = blocks[index];
    if (!target) return;
    const next = [...blocks];
    next[index] = { ...target, [key]: val };
    commitBlocks(next);
  };

  const handleUpdateBlockArrayItemField = (
    blockIndex: number,
    arrayField: string,
    itemIndex: number,
    itemKey: string,
    val: string,
  ) => {
    const target = blocks[blockIndex];
    if (!target) return;
    const arr = Array.isArray(target[arrayField])
      ? ([...(target[arrayField] as Array<Record<string, unknown>>)] as Array<
          Record<string, unknown>
        >)
      : null;
    if (!arr || !arr[itemIndex]) return;
    arr[itemIndex] = { ...arr[itemIndex]!, [itemKey]: val };
    const next = [...blocks];
    next[blockIndex] = { ...target, [arrayField]: arr };
    commitBlocks(next);
  };

  const handleUpdateBlockStyle = (
    index: number,
    patch: Partial<RVCMSBlockStyle> | null,
  ) => {
    const target = blocks[index];
    if (!target) return;
    const next = [...blocks];
    if (patch === null) {
      next[index] = Object.fromEntries(
        Object.entries(target).filter(([k]) => k !== '_style'),
      );
      commitBlocks(next);
      return;
    }
    const merged: Record<string, unknown> = {
      ...(sanitizeBlockStyle(target._style) ?? {}),
      ...patch,
    };
    const cleaned = sanitizeBlockStyle(merged);
    next[index] = cleaned
      ? { ...target, _style: cleaned }
      : Object.fromEntries(
          Object.entries(target).filter(([k]) => k !== '_style'),
        );
    commitBlocks(next);
  };

  const handleAiEditSelectedBlock = async () => {
    if (selectedIndex === null || !activeBlock || !aiSectionPrompt.trim()) {
      message.warning(
        locale === 'id'
          ? 'Tulis instruksi perubahan terlebih dahulu.'
          : 'Please describe the change you want to make.',
      );
      return;
    }
    const targetIdx = selectedIndex;
    const prevBlock = (() => {
      try {
        return JSON.parse(JSON.stringify(activeBlock)) as Record<string, unknown>;
      } catch {
        return { ...activeBlock };
      }
    })();
    setAiSectionBusy(true);
    try {
      const res = await api.aiEditBlock({
        collection: collection.slug,
        field: blocksField.name,
        block: activeBlock,
        prompt: aiSectionPrompt.trim(),
        tone: aiSectionTone,
        locale: activeLocale || locale,
      });
      const next = [...blocks];
      next[targetIdx] = res.block;
      commitBlocks(next);
      setAiUndoSnapshot({ index: targetIdx, block: prevBlock });
      const summaryText = res.summary ?? t.studioAiSuccess;
      setAiLastSummary(summaryText);
      message.success(summaryText);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to edit section with AI',
      );
    } finally {
      setAiSectionBusy(false);
    }
  };

  const handleUndoAiSectionEdit = () => {
    if (!aiUndoSnapshot) return;
    const { index, block } = aiUndoSnapshot;
    if (index >= 0 && index < blocks.length) {
      const next = [...blocks];
      next[index] = block;
      commitBlocks(next);
    }
    setAiUndoSnapshot(null);
    setAiLastSummary(null);
  };

  const handleAiInsertBelow = async () => {
    if (selectedIndex === null || !aiInsertPrompt.trim()) {
      message.warning(
        locale === 'id'
          ? 'Jelaskan seksi baru yang ingin ditambahkan.'
          : 'Please describe the new section you want to insert.',
      );
      return;
    }
    const insertAt = selectedIndex + 1;
    setAiInsertBusy(true);
    try {
      const res = await api.aiGenerateBlocks({
        collection: collection.slug,
        field: blocksField.name,
        prompt: aiInsertPrompt.trim(),
        title: String((titleField ? values[titleField.name] : '') ?? ''),
        tone: aiSectionTone,
        locale: activeLocale || locale,
        maxBlocks: 1,
      });
      const created = res.blocks[0];
      if (!created) {
        throw new Error(
          locale === 'id'
            ? 'AI tidak menghasilkan seksi baru.'
            : 'AI did not return a new section.',
        );
      }
      const next = [...blocks];
      next.splice(insertAt, 0, created);
      commitBlocks(next);
      setAiInsertPrompt('');
      selectAndScrollBlock(insertAt);
      message.success(t.studioAiInserted);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to insert section with AI',
      );
    } finally {
      setAiInsertBusy(false);
    }
  };

  const aiQuickSuggestions = useMemo(
    () =>
      locale === 'id'
        ? [
            'Buat lebih persuasif',
            'Persingkat teks',
            'Terjemahkan ke Inggris',
            'Ganti warna jadi gelap elegan',
            'Tambah 1 item lagi',
          ]
        : [
            'Make it more persuasive',
            'Make copy shorter',
            'Translate to Indonesian',
            'Switch to dark elegant colors',
            'Add 1 more item',
          ],
    [locale],
  );

  const handleSelectTheme = (themeId: string) => {
    if (themeScope === 'page' && themeOverrideField) {
      onFieldChange(themeOverrideField, themeId);
      return;
    }
    setPendingThemeId(themeId);
  };

  const handlePatchCustomization = (patch: Partial<SiteThemeCustomization>) => {
    if (!activeThemeSummary) return;
    const tid = activeThemeSummary.id;
    setPendingCustomizations((prev) => ({
      ...prev,
      [tid]: {
        ...(prev[tid] ?? {}),
        ...patch,
      },
    }));
  };

  const handleResetThemeCustomization = () => {
    if (!activeThemeSummary) return;
    const tid = activeThemeSummary.id;
    setPendingCustomizations((prev) => ({
      ...prev,
      [tid]: {},
    }));
  };

  const handleAiDesignTheme = async () => {
    if (!aiThemePrompt.trim()) {
      message.warning(
        locale === 'id'
          ? 'Jelaskan karakter brand terlebih dahulu.'
          : 'Please describe your brand personality first.',
      );
      return;
    }
    setAiThemeBusy(true);
    try {
      const res = await api.aiGenerateTheme({
        prompt: aiThemePrompt.trim(),
        currentThemeId: effectiveThemeId,
        siteName: String(siteSettings.siteName ?? ''),
      });
      setPendingThemeId(res.themeId);
      setPendingCustomizations((prev) => ({
        ...prev,
        [res.themeId]: res.customization,
      }));
      setThemeScope('global');
      setAiThemeOpen(false);
      setAiThemePrompt('');
      message.success(res.rationale || t.studioThemeSaved);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'AI theme generation failed',
      );
    } finally {
      setAiThemeBusy(false);
    }
  };

  const handleCombinedSave = async (statusOverride?: 'draft' | 'published') => {
    if (themeDirty && activeThemeSummary && canEdit) {
      setSavingTheme(true);
      try {
        const updated = await api.updateSiteTheme({
          activeThemeId: pendingThemeId ?? activeThemeSummary.id,
          themeId: activeThemeSummary.id,
          customization: pendingCustomizations[activeThemeSummary.id] ?? {},
        });
        setThemesData(updated);
      } catch (err) {
        message.error(
          err instanceof Error ? err.message : 'Failed to save theme changes',
        );
      } finally {
        setSavingTheme(false);
      }
    }
    await onSave(statusOverride);
  };

  const activeBlock =
    selectedIndex !== null ? (blocks[selectedIndex] ?? null) : null;
  const activeBlockDef =
    activeBlock && typeof activeBlock.blockType === 'string'
      ? blockDefMap.get(activeBlock.blockType)
      : undefined;
  const activeBlockStyle = activeBlock
    ? (sanitizeBlockStyle(activeBlock._style) ?? {})
    : {};

  const titleValue = titleField
    ? String(unwrapLocalized(titleField, values[titleField.name]) ?? '')
    : '';
  const slugValue = slugField
    ? String(unwrapLocalized(slugField, values[slugField.name]) ?? '')
    : '';
  const isBusy = saving || savingTheme;

  const siteName =
    pickLocalizedString(siteSettings.siteName, activeLocale, defaultLocale, localeSet) ||
    'My Website';
  const tagline = pickLocalizedString(
    siteSettings.tagline,
    activeLocale,
    defaultLocale,
    localeSet,
  );
  const headerCtaLabel = pickLocalizedString(
    siteSettings.headerCtaLabel,
    activeLocale,
    defaultLocale,
    localeSet,
  ).trim();
  const headerCtaUrl = String(siteSettings.headerCtaUrl ?? '').trim();
  const footerText = pickLocalizedString(
    siteSettings.footerText,
    activeLocale,
    defaultLocale,
    localeSet,
  );

  const canvasMaxWidth =
    viewport === 'mobile'
      ? '390px'
      : viewport === 'tablet'
        ? '768px'
        : '100%';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas text-foreground">
      {/* Studio Top Bar */}
      <header className="flex h-14 shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden border-b border-border bg-surface px-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Button size="small" icon={<ArrowLeftOutlined />} onClick={onBack}>
            <span className="hidden lg:inline">{t.editorBack}</span>
          </Button>
          <Tooltip title={t.studioToggleLeftPanel}>
            <Button
              size="small"
              type={showLeftPanel ? 'default' : 'text'}
              icon={<LayoutOutlined />}
              onClick={() => setShowLeftPanel((v) => !v)}
            />
          </Tooltip>
          {titleField && (
            <Input
              size="small"
              variant="borderless"
              disabled={!canEdit}
              value={titleValue}
              placeholder={t.studioTitlePlaceholder}
              onChange={(e) => onFieldChange(titleField, e.target.value)}
              className="min-w-[80px] max-w-[160px] font-semibold sm:max-w-[240px]"
            />
          )}
          {hasLocalizedFields &&
            localization &&
            localization.locales.length > 1 &&
            onLocaleChange && (
              <Select
                size="small"
                value={activeLocale}
                onChange={onLocaleChange}
                className="w-[66px] shrink-0"
                options={localization.locales.map((l) => ({
                  value: l.code,
                  label: l.code.toUpperCase(),
                }))}
              />
            )}
          {slugValue && (
            <Tag className="m-0 hidden font-mono text-[10px] xl:inline-flex">
              /{slugValue}
            </Tag>
          )}
          {collection.drafts &&
            (metaStatus === 'published' ? (
              <Tag color="success" className="m-0 hidden xl:inline-flex">
                {t.editorPublished}
              </Tag>
            ) : scheduledPublishAt ? (
              <Tag color="processing" className="m-0 hidden xl:inline-flex">
                {t.editorScheduled}
              </Tag>
            ) : (
              <Tag color="default" className="m-0 hidden xl:inline-flex">
                {t.editorDraft}
              </Tag>
            ))}
          {dirty && (
            <Tag color="warning" className="m-0 shrink-0 text-[10px]">
              {t.editorUnsaved}
            </Tag>
          )}
          {themeDirty && (
            <Tag color="purple" className="m-0 hidden shrink-0 text-[10px] sm:inline-flex">
              {t.studioThemeDirtyTag}
            </Tag>
          )}
        </div>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <Segmented
            size="small"
            value={viewport}
            onChange={(val) =>
              setViewport(val as 'desktop' | 'tablet' | 'mobile')
            }
            options={[
              { value: 'desktop', icon: <DesktopOutlined />, title: 'Desktop' },
              { value: 'tablet', icon: <TabletOutlined />, title: 'Tablet' },
              { value: 'mobile', icon: <MobileOutlined />, title: 'Mobile' },
            ]}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {aiEnabled && canEdit && (
            <Button
              size="small"
              icon={<RobotOutlined />}
              onClick={onOpenAiBlocks}
            >
              <span className="hidden lg:inline">AI</span>
            </Button>
          )}
          <Button
            size="small"
            icon={<FormOutlined />}
            onClick={onSwitchToForm}
          >
            <span className="hidden xl:inline">{t.studioFormBtn}</span>
          </Button>
          {previewUrl && (
            <Button
              size="small"
              icon={<EyeOutlined />}
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="hidden xl:inline">{t.studioOpenLive}</span>
            </Button>
          )}
          {canEdit &&
            (collection.drafts ? (
              <>
                <Button
                  size="small"
                  icon={<SaveOutlined />}
                  loading={isBusy}
                  onClick={() => void handleCombinedSave('draft')}
                >
                  <span className="hidden lg:inline">{t.editorSaveDraft}</span>
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckOutlined />}
                  loading={isBusy}
                  onClick={() => void handleCombinedSave('published')}
                >
                  {t.editorPublish}
                </Button>
              </>
            ) : (
              <Button
                size="small"
                type="primary"
                icon={<SaveOutlined />}
                loading={isBusy}
                onClick={() => void handleCombinedSave()}
              >
                {t.editorSave}
              </Button>
            ))}
          <Tooltip title={t.studioToggleRightPanel}>
            <Button
              size="small"
              type={showRightPanel ? 'default' : 'text'}
              icon={<ControlOutlined />}
              onClick={() => setShowRightPanel((v) => !v)}
            />
          </Tooltip>
        </div>
      </header>

      {/* Main 3-Panel Studio Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Panel: Layers + Theme Switcher */}
        {showLeftPanel && (
        <aside className="flex w-[248px] shrink-0 flex-col border-r border-border bg-surface">
          <div className="border-b border-border p-3">
            <Segmented
              block
              value={leftTab}
              onChange={(val) => setLeftTab(val as 'sections' | 'theme')}
              options={[
                {
                  value: 'sections',
                  icon: <LayoutOutlined />,
                  label: t.studioTabSections,
                },
                {
                  value: 'theme',
                  icon: <BgColorsOutlined />,
                  label: t.studioTabTheme,
                },
              ]}
            />
          </div>

          {leftTab === 'sections' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-foreground/55">
                  {blocks.length} {t.studioSectionCount}
                </span>
                {canEdit && (
                  <Button
                    size="small"
                    type="primary"
                    ghost
                    icon={<PlusOutlined />}
                    onClick={() => setInsertModalIndex(blocks.length)}
                  >
                    {t.studioAddSection}
                  </Button>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
                {blocks.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-foreground/55">
                    {t.studioEmptyTitle}
                  </div>
                ) : (
                  blocks.map((block, idx) => {
                    const blockType = String(block.blockType ?? 'section');
                    const def = blockDefMap.get(blockType);
                    const isSelected = selectedIndex === idx;
                    const isHidden = Boolean(
                      sanitizeBlockStyle(block._style)?.hidden,
                    );
                    const isDragOver =
                      dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

                    return (
                      <div
                        key={`${blockType}-${idx}`}
                        draggable={canEdit}
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => {
                          if (dragIndex === null) return;
                          e.preventDefault();
                          setDragOverIndex(idx);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragIndex !== null && dragIndex !== idx) {
                            handleMoveBlock(dragIndex, idx);
                          }
                          setDragIndex(null);
                          setDragOverIndex(null);
                        }}
                        onDragEnd={() => {
                          setDragIndex(null);
                          setDragOverIndex(null);
                        }}
                        onClick={() => selectAndScrollBlock(idx)}
                        className={`group flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 transition ${
                          isSelected
                            ? 'border-primary bg-primary/10 shadow-xs'
                            : 'border-border/70 bg-canvas/50 hover:border-primary/50'
                        } ${isDragOver ? 'ring-2 ring-primary/50' : ''} ${
                          isHidden ? 'opacity-55' : ''
                        }`}
                      >
                        {canEdit && (
                          <HolderOutlined className="shrink-0 cursor-grab text-xs opacity-40 active:cursor-grabbing" />
                        )}
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface font-mono text-[11px] font-bold text-primary ring-1 ring-border">
                          {getBlockGlyph(blockType)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-foreground">
                            {summarizeBlockTitle(block, def)}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-foreground/50">
                            <span>{def?.label ?? blockType}</span>
                            {isHidden && (
                              <Tag className="m-0 px-1 text-[9px] leading-3">
                                {t.studioHiddenBadge}
                              </Tag>
                            )}
                          </div>
                        </div>
                        {canEdit && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                          >
                            <Tooltip title={isHidden ? t.studioShow : t.studioHide}>
                              <Button
                                size="small"
                                type="text"
                                icon={
                                  isHidden ? (
                                    <EyeOutlined />
                                  ) : (
                                    <EyeInvisibleOutlined />
                                  )
                                }
                                onClick={() => handleToggleHidden(idx)}
                              />
                            </Tooltip>
                            <Button
                              size="small"
                              type="text"
                              icon={<CopyOutlined />}
                              onClick={() => handleDuplicateBlock(idx)}
                            />
                            <Popconfirm
                              title={
                                locale === 'id'
                                  ? 'Hapus seksi ini?'
                                  : 'Delete this section?'
                              }
                              okText={t.editorDelete}
                              okButtonProps={{ danger: true }}
                              onConfirm={() => handleDeleteBlock(idx)}
                            >
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                              />
                            </Popconfirm>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
              {themeOverrideField && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-foreground/55">
                    {t.studioThemeScope}
                  </div>
                  <Segmented
                    block
                    size="small"
                    value={themeScope}
                    onChange={(val) => {
                      const next = val as 'global' | 'page';
                      setThemeScope(next);
                      if (next === 'global' && themeOverrideField) {
                        onFieldChange(themeOverrideField, null);
                      } else if (next === 'page' && themeOverrideField) {
                        onFieldChange(themeOverrideField, effectiveThemeId);
                      }
                    }}
                    options={[
                      { label: t.studioThemeScopeGlobal, value: 'global' },
                      { label: t.studioThemeScopePage, value: 'page' },
                    ]}
                  />
                </div>
              )}

              {aiEnabled && canEdit && (
                <Button
                  block
                  icon={<ThunderboltOutlined />}
                  onClick={() => setAiThemeOpen(true)}
                >
                  {t.studioAiThemeBtn}
                </Button>
              )}

              <div className="space-y-2">
                {(themesData?.themes ?? []).map((themeItem) => {
                  const isActive = effectiveThemeId === themeItem.id;
                  const custom = pendingCustomizations[themeItem.id];
                  const preview = resolveClientSiteTheme(themeItem, custom);
                  return (
                    <button
                      key={themeItem.id}
                      type="button"
                      onClick={() => handleSelectTheme(themeItem.id)}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        isActive
                          ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                          : 'border-border bg-canvas/50 hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {themeItem.name}
                        </span>
                        {isActive && (
                          <CheckCircleFilled className="shrink-0 text-xs text-primary" />
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          {[
                            preview.tokens.canvas,
                            preview.tokens.surface,
                            preview.tokens.accent,
                            preview.tokens.ink,
                          ].map((hex, i) => (
                            <span
                              key={i}
                              className="inline-block h-3.5 w-3.5 rounded-full border border-border"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="text-[10px] capitalize text-foreground/50">
                          {preview.layout.colorMode} · {preview.layout.fontPairing}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeThemeSummary && themeScope === 'global' && (
                <div className="space-y-3 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">
                      {t.themesSettingsTitle}
                    </span>
                    <Button
                      size="small"
                      type="text"
                      icon={<UndoOutlined />}
                      onClick={handleResetThemeCustomization}
                    >
                      {t.themesReset}
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <div className="mb-1 text-[10px] opacity-65">
                        {t.themesPrimaryAccent}
                      </div>
                      <ColorPicker
                        size="small"
                        value={
                          activeCustomization.accent ??
                          activeThemeSummary.tokens.accent
                        }
                        onChange={(c) =>
                          handlePatchCustomization({
                            accent: extractHex(
                              c,
                              activeThemeSummary.tokens.accent,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[10px] opacity-65">
                        {t.themesCanvas}
                      </div>
                      <ColorPicker
                        size="small"
                        value={
                          resolvedTheme?.tokens.canvas ??
                          activeThemeSummary.tokens.canvas
                        }
                        onChange={(c) =>
                          handlePatchCustomization({
                            canvas: extractHex(
                              c,
                              activeThemeSummary.tokens.canvas,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[10px] opacity-65">
                        {t.themesSurface}
                      </div>
                      <ColorPicker
                        size="small"
                        value={
                          resolvedTheme?.tokens.surface ??
                          activeThemeSummary.tokens.surface
                        }
                        onChange={(c) =>
                          handlePatchCustomization({
                            surface: extractHex(
                              c,
                              activeThemeSummary.tokens.surface,
                            ),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-[11px] font-medium">
                      {t.themesColorMode}
                    </div>
                    <Segmented
                      block
                      size="small"
                      value={
                        activeCustomization.colorMode ??
                        activeThemeSummary.layout.colorMode
                      }
                      options={COLOR_MODE_OPTIONS}
                      onChange={(val) => {
                        const mode = val as SiteThemeColorMode;
                        const patch: Partial<SiteThemeCustomization> = {
                          colorMode: mode,
                        };
                        if (mode === 'dark') {
                          if (
                            typeof activeCustomization.canvas === 'string' &&
                            !isDarkHex(activeCustomization.canvas)
                          ) {
                            patch.canvas = null;
                          }
                          if (
                            typeof activeCustomization.surface === 'string' &&
                            !isDarkHex(activeCustomization.surface)
                          ) {
                            patch.surface = null;
                          }
                        } else {
                          if (
                            typeof activeCustomization.canvas === 'string' &&
                            isDarkHex(activeCustomization.canvas)
                          ) {
                            patch.canvas = null;
                          }
                          if (
                            typeof activeCustomization.surface === 'string' &&
                            isDarkHex(activeCustomization.surface)
                          ) {
                            patch.surface = null;
                          }
                        }
                        handlePatchCustomization(patch);
                      }}
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span>{t.themesCornerRadius}</span>
                      <span className="font-mono opacity-65">
                        {activeCustomization.radius ??
                          activeThemeSummary.tokens.radius}
                        px
                      </span>
                    </div>
                    <Slider
                      min={0}
                      max={32}
                      value={
                        activeCustomization.radius ??
                        activeThemeSummary.tokens.radius
                      }
                      onChange={(val) =>
                        handlePatchCustomization({ radius: val })
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <div>
                      <div className="mb-1 text-[11px] opacity-75">
                        {t.themesFontPairing}
                      </div>
                      <Select
                        size="small"
                        className="w-full"
                        value={
                          activeCustomization.fontPairing ??
                          activeThemeSummary.layout.fontPairing
                        }
                        options={FONT_PAIRING_OPTIONS}
                        onChange={(val) =>
                          handlePatchCustomization({ fontPairing: val })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] opacity-75">
                        {t.themesHeaderStyle}
                      </div>
                      <Select
                        size="small"
                        className="w-full"
                        value={
                          activeCustomization.headerStyle ??
                          activeThemeSummary.layout.headerStyle
                        }
                        options={HEADER_STYLE_OPTIONS}
                        onChange={(val) =>
                          handlePatchCustomization({ headerStyle: val })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] opacity-75">
                        {t.themesHeroLayout}
                      </div>
                      <Select
                        size="small"
                        className="w-full"
                        value={
                          activeCustomization.heroStyle ??
                          activeThemeSummary.layout.heroStyle
                        }
                        options={HERO_STYLE_OPTIONS}
                        onChange={(val) =>
                          handlePatchCustomization({ heroStyle: val })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] opacity-75">
                        {t.themesCardStyle}
                      </div>
                      <Select
                        size="small"
                        className="w-full"
                        value={
                          activeCustomization.cardStyle ??
                          activeThemeSummary.layout.cardStyle
                        }
                        options={CARD_STYLE_OPTIONS}
                        onChange={(val) =>
                          handlePatchCustomization({ cardStyle: val })
                        }
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] opacity-75">
                        {t.themesSectionLayout}
                      </div>
                      <Select
                        size="small"
                        className="w-full"
                        value={
                          activeCustomization.sectionLayout ??
                          activeThemeSummary.layout.sectionLayout ??
                          'classic-grid'
                        }
                        options={SECTION_LAYOUT_OPTIONS}
                        onChange={(val) =>
                          handlePatchCustomization({ sectionLayout: val })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
        )}

        {/* Center Live Interactive Canvas */}
        <main
          ref={canvasRef}
          onClick={() => setSelectedIndex(null)}
          className="rv-studio-canvas min-w-0 flex-1 overflow-auto bg-[radial-gradient(var(--ant-color-border)_1px,transparent_1px)] [background-size:16px_16px] p-2 sm:p-4"
        >
          {studioLoading || !resolvedTheme ? (
            <div className="flex h-full min-h-[360px] items-center justify-center">
              <Spin size="large" />
            </div>
          ) : (
            <div
              data-rv-studio-viewport={viewport}
              className="mx-auto overflow-hidden rounded-2xl border border-border shadow-xl transition-all duration-200"
              style={{ width: '100%', maxWidth: canvasMaxWidth }}
              onClick={(e) => {
                // Prevent navigating away when clicking links inside the live canvas
                const anchor = (e.target as HTMLElement | null)?.closest('a');
                if (anchor) {
                  e.preventDefault();
                }
              }}
            >
              <RVCMSThemeShell
                theme={resolvedTheme}
                siteName={siteName}
                tagline={tagline}
                logoUrl={
                  typeof siteSettings.logoUrl === 'string'
                    ? siteSettings.logoUrl
                    : undefined
                }
                navLinks={navLinks}
                headerCtaLabel={headerCtaLabel || undefined}
                headerCtaUrl={headerCtaUrl || undefined}
                footerText={footerText || undefined}
                whatsappNumber={
                  typeof siteSettings.whatsappNumber === 'string'
                    ? siteSettings.whatsappNumber
                    : undefined
                }
                whatsappMessage={
                  typeof siteSettings.whatsappMessage === 'string'
                    ? siteSettings.whatsappMessage
                    : undefined
                }
                socialLinks={{
                  instagram:
                    typeof siteSettings.instagramUrl === 'string'
                      ? siteSettings.instagramUrl
                      : undefined,
                  tiktok:
                    typeof siteSettings.tiktokUrl === 'string'
                      ? siteSettings.tiktokUrl
                      : undefined,
                  linkedin:
                    typeof siteSettings.linkedinUrl === 'string'
                      ? siteSettings.linkedinUrl
                      : undefined,
                  youtube:
                    typeof siteSettings.youtubeUrl === 'string'
                      ? siteSettings.youtubeUrl
                      : undefined,
                  email:
                    typeof siteSettings.contactEmail === 'string'
                      ? siteSettings.contactEmail
                      : undefined,
                }}
                showColorModeToggle={false}
                enableVisualEditing={false}
              >
                {blocks.length === 0 ? (
                  <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-6 py-24 text-center">
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        <div className="space-y-1">
                          <div className="text-base font-semibold">
                            {t.studioEmptyTitle}
                          </div>
                          <div className="text-xs opacity-70">
                            {t.studioEmptyDesc}
                          </div>
                        </div>
                      }
                    >
                      <Space wrap className="mt-2">
                        {canEdit && (
                          <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              setInsertModalIndex(0);
                            }}
                          >
                            {t.studioAddFirstSection}
                          </Button>
                        )}
                        {aiEnabled && canEdit && (
                          <Button
                            icon={<RobotOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenAiBlocks();
                            }}
                          >
                            {t.studioBuildWithAi}
                          </Button>
                        )}
                      </Space>
                    </Empty>
                  </div>
                ) : (
                  <RVCMSBlockRenderer
                    blocks={blocks}
                    theme={resolvedTheme}
                    posts={posts}
                    activeLocale={activeLocale}
                    fieldName={blocksField.name}
                    showHiddenBlocks={true}
                    inlineEdit={
                      canEdit
                        ? {
                            onChangeField: (blockIdx, fieldKey, val) =>
                              handleUpdateBlockField(blockIdx, fieldKey, val),
                            onChangeArrayItemField: (
                              blockIdx,
                              arrayField,
                              itemIdx,
                              itemKey,
                              val,
                            ) =>
                              handleUpdateBlockArrayItemField(
                                blockIdx,
                                arrayField,
                                itemIdx,
                                itemKey,
                                val,
                              ),
                            onPickImage: (blockIdx, fieldKey) =>
                              setMediaPickTarget({
                                blockIndex: blockIdx,
                                fieldKey,
                              }),
                            changePhotoLabel: t.studioChangePhoto,
                          }
                        : undefined
                    }
                    renderBlockWrapper={({ index, block, blockType, hidden, children }) => {
                      const isSelected = selectedIndex === index;
                      const def = blockDefMap.get(blockType);
                      return (
                        <div
                          data-studio-block-index={index}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedIndex(index);
                            setShowRightPanel(true);
                            if (
                              typeof window !== 'undefined' &&
                              window.innerWidth < 1100
                            ) {
                              setShowLeftPanel(false);
                            }
                          }}
                          className={`group/block relative cursor-pointer transition ${
                            isSelected
                              ? 'outline outline-2 outline-offset-2 outline-primary'
                              : 'hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-primary/60'
                          }`}
                        >
                          {/* Floating Section Toolbar */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`absolute right-2 top-2 z-20 flex items-center gap-1 rounded-lg border border-border bg-surface/95 px-2 py-1 text-[11px] text-foreground shadow-md backdrop-blur transition-opacity ${
                              isSelected
                                ? 'opacity-100'
                                : 'pointer-events-none opacity-0 group-hover/block:pointer-events-auto group-hover/block:opacity-100'
                            }`}
                          >
                            <span className="mr-1 font-semibold">
                              {def?.label ?? blockType}
                            </span>
                            {hidden && (
                              <Tag className="m-0 px-1 text-[9px] leading-3">
                                {t.studioHiddenBadge}
                              </Tag>
                            )}
                            {canEdit && (
                              <>
                                {aiEnabled && (
                                  <Tooltip title={t.studioAiEditSectionTooltip}>
                                    <Button
                                      size="small"
                                      type="text"
                                      icon={<ThunderboltOutlined />}
                                      className="text-primary"
                                      onClick={() => {
                                        setSelectedIndex(index);
                                        setInspectorTab('ai');
                                        setShowRightPanel(true);
                                        if (
                                          typeof window !== 'undefined' &&
                                          window.innerWidth < 1100
                                        ) {
                                          setShowLeftPanel(false);
                                        }
                                      }}
                                    />
                                  </Tooltip>
                                )}
                                <Tooltip title={t.studioMoveUp}>
                                  <Button
                                    size="small"
                                    type="text"
                                    icon={<ArrowUpOutlined />}
                                    disabled={index === 0}
                                    onClick={() => handleMoveBlock(index, index - 1)}
                                  />
                                </Tooltip>
                                <Tooltip title={t.studioMoveDown}>
                                  <Button
                                    size="small"
                                    type="text"
                                    icon={<ArrowDownOutlined />}
                                    disabled={index === blocks.length - 1}
                                    onClick={() => handleMoveBlock(index, index + 1)}
                                  />
                                </Tooltip>
                                <Tooltip title={hidden ? t.studioShow : t.studioHide}>
                                  <Button
                                    size="small"
                                    type="text"
                                    icon={
                                      hidden ? (
                                        <EyeOutlined />
                                      ) : (
                                        <EyeInvisibleOutlined />
                                      )
                                    }
                                    onClick={() => handleToggleHidden(index)}
                                  />
                                </Tooltip>
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<CopyOutlined />}
                                  onClick={() => handleDuplicateBlock(index)}
                                />
                                <Button
                                  size="small"
                                  type="text"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() => handleDeleteBlock(index)}
                                />
                              </>
                            )}
                          </div>

                          {children}

                          {/* Inline Insert Section Handle */}
                          {canEdit && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex justify-center py-1 opacity-0 transition-opacity group-hover/block:opacity-100"
                            >
                              <button
                                type="button"
                                onClick={() => setInsertModalIndex(index + 1)}
                                className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-surface px-3 py-0.5 text-[11px] font-medium text-primary shadow-sm transition hover:bg-primary hover:text-white"
                              >
                                <PlusOutlined />
                                <span>{t.studioAddHere}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                )}
              </RVCMSThemeShell>
            </div>
          )}
        </main>

        {/* Right Panel: Selected Section Inspector (Content + Free Style) */}
        {showRightPanel && (
        <aside className="flex w-[304px] shrink-0 flex-col border-l border-border bg-surface">
          {activeBlock && activeBlockDef && selectedIndex !== null ? (
            <>
              <div className="border-b border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono text-xs font-bold text-primary">
                      {getBlockGlyph(activeBlockDef.type)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {activeBlockDef.label ?? activeBlockDef.type}
                      </div>
                      <div className="truncate text-[10px] text-foreground/50">
                        {summarizeBlockTitle(activeBlock, activeBlockDef)}
                      </div>
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => handleDeleteBlock(selectedIndex)}
                    />
                  )}
                </div>
                <Segmented
                  block
                  value={inspectorTab}
                  onChange={(val) =>
                    setInspectorTab(val as 'content' | 'style' | 'ai')
                  }
                  options={[
                    { value: 'content', label: t.studioTabContent },
                    { value: 'style', label: t.studioTabStyle },
                    ...(aiEnabled && canEdit
                      ? [{ value: 'ai', label: t.studioTabAi }]
                      : []),
                  ]}
                />
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
                {inspectorTab === 'content' ? (
                  <div className="space-y-4">
                    {activeBlockDef.fields.map((field) => (
                      <FieldRenderer
                        key={`${selectedIndex}:${field.name}`}
                        field={field}
                        value={activeBlock[field.name]}
                        formValues={activeBlock}
                        readOnly={!canEdit}
                        api={api}
                        supportsPresign={supportsPresign}
                        customFields={customFields}
                        collections={collections}
                        localization={localization}
                        onChange={(val) =>
                          handleUpdateBlockField(selectedIndex, field.name, val)
                        }
                      />
                    ))}
                  </div>
                ) : inspectorTab === 'ai' && aiEnabled && canEdit ? (
                  <div className="space-y-5">
                    <div className="space-y-3 rounded-xl border border-border bg-canvas/40 p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <ThunderboltOutlined className="text-primary" />
                        <span>{t.studioAiEditTitle}</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-foreground/60">
                          {t.studioAiSuggestionsTitle}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {aiQuickSuggestions.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setAiSectionPrompt(chip)}
                              className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-foreground/80 transition hover:border-primary hover:text-primary"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-foreground/70">
                          {t.studioAiEditPromptLabel}
                        </div>
                        <Input.TextArea
                          rows={3}
                          value={aiSectionPrompt}
                          onChange={(e) => setAiSectionPrompt(e.target.value)}
                          placeholder={t.studioAiEditPlaceholder}
                          disabled={aiSectionBusy}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              void handleAiEditSelectedBlock();
                            }
                          }}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-foreground/70">
                          {t.studioAiToneLabel}
                        </div>
                        <Select
                          size="small"
                          className="w-full"
                          value={aiSectionTone}
                          onChange={(val) => setAiSectionTone(val)}
                          options={[
                            { value: 'editorial', label: 'Editorial' },
                            { value: 'professional', label: 'Professional' },
                            { value: 'casual', label: 'Casual' },
                            { value: 'technical', label: 'Technical' },
                          ]}
                        />
                      </div>

                      <Button
                        block
                        type="primary"
                        icon={<ThunderboltOutlined />}
                        loading={aiSectionBusy}
                        disabled={!aiSectionPrompt.trim()}
                        onClick={() => void handleAiEditSelectedBlock()}
                      >
                        {t.studioAiApplyBtn}
                      </Button>

                      {(aiLastSummary || aiUndoSnapshot) && (
                        <div className="flex items-start justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5 text-[11px]">
                          <span className="leading-snug text-foreground/80">
                            {aiLastSummary ?? t.studioAiSuccess}
                          </span>
                          {aiUndoSnapshot && (
                            <Button
                              size="small"
                              icon={<UndoOutlined />}
                              onClick={handleUndoAiSectionEdit}
                              className="shrink-0"
                            >
                              {t.studioAiUndoBtn}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-border bg-canvas/40 p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <PlusOutlined className="text-primary" />
                        <span>{t.studioAiInsertTitle}</span>
                      </div>
                      <Input.TextArea
                        rows={2}
                        value={aiInsertPrompt}
                        onChange={(e) => setAiInsertPrompt(e.target.value)}
                        placeholder={t.studioAiInsertPlaceholder}
                        disabled={aiInsertBusy}
                      />
                      <Button
                        block
                        icon={<RobotOutlined />}
                        loading={aiInsertBusy}
                        disabled={!aiInsertPrompt.trim()}
                        onClick={() => void handleAiInsertBelow()}
                      >
                        {t.studioAiInsertBtn}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between rounded-lg border border-border bg-canvas/50 px-3 py-2.5">
                      <span className="text-xs font-medium">
                        {t.studioStyleShowSection}
                      </span>
                      <Switch
                        size="small"
                        disabled={!canEdit}
                        checked={!activeBlockStyle.hidden}
                        onChange={(checked) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            hidden: checked ? undefined : true,
                          })
                        }
                      />
                    </div>

                    {/* Background Color */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">
                          {t.studioStyleBg}
                        </span>
                        {activeBlockStyle.bgColor && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBlockStyle(selectedIndex, {
                                bgColor: undefined,
                              })
                            }
                            className="text-[11px] text-primary hover:underline"
                          >
                            {t.studioResetColor}
                          </button>
                        )}
                      </div>
                      <ColorPicker
                        showText
                        disabled={!canEdit}
                        value={activeBlockStyle.bgColor ?? '#ffffff'}
                        onChange={(c) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            bgColor: extractHex(c, '#ffffff'),
                          })
                        }
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {STUDIO_STYLE_SWATCHES.map((hex) => (
                          <button
                            key={`bg-${hex}`}
                            type="button"
                            disabled={!canEdit}
                            title={hex}
                            onClick={() =>
                              handleUpdateBlockStyle(selectedIndex, {
                                bgColor: hex,
                              })
                            }
                            className={`h-5 w-5 rounded border transition hover:scale-110 ${
                              activeBlockStyle.bgColor === hex
                                ? 'border-primary ring-1 ring-primary'
                                : 'border-border'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Text Color */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">
                          {t.studioStyleText}
                        </span>
                        {activeBlockStyle.textColor && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBlockStyle(selectedIndex, {
                                textColor: undefined,
                              })
                            }
                            className="text-[11px] text-primary hover:underline"
                          >
                            {t.studioResetColor}
                          </button>
                        )}
                      </div>
                      <ColorPicker
                        showText
                        disabled={!canEdit}
                        value={activeBlockStyle.textColor ?? '#111827'}
                        onChange={(c) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            textColor: extractHex(c, '#111827'),
                          })
                        }
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {['#111827', '#181512', '#334155', '#ffffff', '#f8fafc', '#fef3c7'].map(
                          (hex) => (
                            <button
                              key={`ink-${hex}`}
                              type="button"
                              disabled={!canEdit}
                              title={hex}
                              onClick={() =>
                                handleUpdateBlockStyle(selectedIndex, {
                                  textColor: hex,
                                })
                              }
                              className={`h-5 w-5 rounded border transition hover:scale-110 ${
                                activeBlockStyle.textColor === hex
                                  ? 'border-primary ring-1 ring-primary'
                                  : 'border-border'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ),
                        )}
                      </div>
                    </div>

                    {/* Accent / Button Color */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">
                          {t.studioStyleAccent}
                        </span>
                        {activeBlockStyle.accentColor && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBlockStyle(selectedIndex, {
                                accentColor: undefined,
                              })
                            }
                            className="text-[11px] text-primary hover:underline"
                          >
                            {t.studioResetColor}
                          </button>
                        )}
                      </div>
                      <ColorPicker
                        showText
                        disabled={!canEdit}
                        value={
                          activeBlockStyle.accentColor ??
                          resolvedTheme?.tokens.accent ??
                          '#0f766e'
                        }
                        onChange={(c) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            accentColor: extractHex(c, '#0f766e'),
                          })
                        }
                      />
                    </div>

                    {/* Alignment */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium">
                        {t.studioStyleAlign}
                      </div>
                      <Segmented
                        block
                        disabled={!canEdit}
                        value={activeBlockStyle.align ?? 'default'}
                        onChange={(val) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            align:
                              val === 'default'
                                ? undefined
                                : (val as 'left' | 'center'),
                          })
                        }
                        options={[
                          { label: t.studioStyleAlignDefault, value: 'default' },
                          { label: t.studioStyleAlignLeft, value: 'left' },
                          { label: t.studioStyleAlignCenter, value: 'center' },
                        ]}
                      />
                    </div>

                    {/* Vertical Padding */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium">
                        {t.studioStylePadding}
                      </div>
                      <Segmented
                        block
                        disabled={!canEdit}
                        value={activeBlockStyle.paddingY ?? 'normal'}
                        onChange={(val) =>
                          handleUpdateBlockStyle(selectedIndex, {
                            paddingY: val as 'compact' | 'normal' | 'spacious',
                          })
                        }
                        options={[
                          { label: t.studioStylePadCompact, value: 'compact' },
                          { label: t.studioStylePadNormal, value: 'normal' },
                          { label: t.studioStylePadSpacious, value: 'spacious' },
                        ]}
                      />
                    </div>

                    <Button
                      block
                      icon={<UndoOutlined />}
                      disabled={!canEdit}
                      onClick={() => handleUpdateBlockStyle(selectedIndex, null)}
                    >
                      {t.studioStyleReset}
                    </Button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <Typography.Text strong className="block text-sm">
                {t.studioPageSettings}
              </Typography.Text>
              <Alert
                type="info"
                showIcon
                title={t.studioClickToEditHint}
                description={t.studioInlineHint}
                className="text-xs"
              />
              {titleField && (
                <FieldRenderer
                  field={titleField}
                  value={unwrapLocalized(titleField, values[titleField.name])}
                  formValues={values}
                  error={errors[titleField.name]}
                  readOnly={!canEdit}
                  api={api}
                  supportsPresign={supportsPresign}
                  customFields={customFields}
                  collections={collections}
                  localization={localization}
                  onChange={(val) => onFieldChange(titleField, val)}
                />
              )}
              {slugField && (
                <FieldRenderer
                  field={slugField}
                  value={unwrapLocalized(slugField, values[slugField.name])}
                  formValues={values}
                  error={errors[slugField.name]}
                  readOnly={!canEdit}
                  api={api}
                  supportsPresign={supportsPresign}
                  customFields={customFields}
                  collections={collections}
                  localization={localization}
                  onChange={(val) => onFieldChange(slugField, val)}
                />
              )}
              {excerptField && (
                <FieldRenderer
                  field={excerptField}
                  value={unwrapLocalized(excerptField, values[excerptField.name])}
                  formValues={values}
                  error={errors[excerptField.name]}
                  readOnly={!canEdit}
                  api={api}
                  supportsPresign={supportsPresign}
                  customFields={customFields}
                  collections={collections}
                  localization={localization}
                  onChange={(val) => onFieldChange(excerptField, val)}
                />
              )}
              <Button block icon={<FormOutlined />} onClick={onSwitchToForm}>
                {t.studioFormBtn}
              </Button>
            </div>
          )}
        </aside>
        )}
      </div>

      {/* Section Picker Gallery Modal */}
      <Modal
        open={insertModalIndex !== null}
        title={t.studioInsertSectionTitle}
        onCancel={() => setInsertModalIndex(null)}
        footer={null}
        width={680}
        destroyOnHidden
      >
        <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
          {blocksField.blocks.map((blockDef) => (
            <button
              key={blockDef.type}
              type="button"
              onClick={() =>
                handleInsertBlock(blockDef, insertModalIndex ?? blocks.length)
              }
              className="flex flex-col items-start gap-2 rounded-xl border border-border bg-canvas/50 p-3.5 text-left transition hover:border-primary hover:bg-primary/5 hover:shadow-sm"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface font-mono text-sm font-bold text-primary ring-1 ring-border">
                {getBlockGlyph(blockDef.type)}
              </span>
              <div>
                <div className="text-sm font-semibold text-foreground">
                  {blockDef.label ?? blockDef.type}
                </div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-foreground/45">
                  {blockDef.type}
                </div>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* AI Theme Designer Modal inside Studio */}
      <Modal
        open={aiThemeOpen}
        onCancel={() => setAiThemeOpen(false)}
        title={
          <Space>
            <ThunderboltOutlined />
            <span>{t.themesAiModalTitle}</span>
          </Space>
        }
        okText={t.themesAiGenerate}
        confirmLoading={aiThemeBusy}
        onOk={() => void handleAiDesignTheme()}
        destroyOnHidden
      >
        <div className="space-y-3 pt-1">
          <Alert type="info" showIcon title={t.themesAiInfo} />
          <Input.TextArea
            rows={4}
            value={aiThemePrompt}
            onChange={(e) => setAiThemePrompt(e.target.value)}
            placeholder={
              locale === 'id'
                ? 'Contoh: Kedai kopi minimalis hangat dengan aksen terakota, font serif elegan, latar krem...'
                : 'e.g. Warm minimalist coffee roaster with terracotta accent, serif headings, and cream canvas...'
            }
          />
        </div>
      </Modal>

      {/* 1-Click Canvas Media Picker */}
      <MediaPickerModal
        open={mediaPickTarget !== null}
        api={api}
        supportsPresign={supportsPresign}
        multiple={false}
        selectedIds={[]}
        onClose={() => setMediaPickTarget(null)}
        onSelect={(docs) => {
          const picked = docs[0];
          if (!picked || !mediaPickTarget) return;
          const url = typeof picked.url === 'string' ? picked.url : '';
          if (!url) return;
          const { blockIndex, fieldKey } = mediaPickTarget;
          const targetBlock = blocks[blockIndex];
          if (!targetBlock) return;
          const nextBlock: Record<string, unknown> = {
            ...targetBlock,
            [fieldKey]: url,
          };
          if (
            fieldKey === 'imageUrl' &&
            (!targetBlock.imageAlt || !String(targetBlock.imageAlt).trim())
          ) {
            const altText =
              typeof picked.alt === 'string' && picked.alt.trim()
                ? picked.alt.trim()
                : typeof picked.filename === 'string'
                  ? picked.filename
                  : '';
            if (altText) nextBlock.imageAlt = altText;
          }
          const next = [...blocks];
          next[blockIndex] = nextBlock;
          commitBlocks(next);
          setSelectedIndex(blockIndex);
          setMediaPickTarget(null);
        }}
      />
    </div>
  );
}
