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
import type { RVCMSApiClient, SiteThemesResponse } from '../lib/api-client.js';

export interface ThemesViewProps {
  api: RVCMSApiClient;
}

const CATEGORY_OPTIONS: Array<{ label: string; value: 'all' | SiteThemeCategory }> = [
  { label: 'All', value: 'all' },
  { label: 'Editorial', value: 'editorial' },
  { label: 'SaaS', value: 'saas' },
  { label: 'Commerce', value: 'commerce' },
  { label: 'Creative', value: 'creative' },
  { label: 'Corporate', value: 'corporate' },
  { label: 'Blog', value: 'blog' },
  { label: 'Custom', value: 'custom' },
];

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

function ThemeMiniMockup({
  theme,
  customization,
  compact = false,
}: {
  theme: SiteThemeSummary;
  customization?: SiteThemeCustomization;
  compact?: boolean;
}) {
  const canvas = customization?.canvas ?? theme.tokens.canvas;
  const surface = customization?.surface ?? theme.tokens.surface;
  const border = theme.tokens.border;
  const ink = theme.tokens.ink;
  const muted = theme.tokens.muted;
  const accent = customization?.accent ?? theme.tokens.accent;
  const accentInk = theme.tokens.accentInk;
  const radius = customization?.radius ?? theme.tokens.radius;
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

  // Customizer drawer state (controlled React state, zero Form.useForm warnings)
  const [editingTheme, setEditingTheme] = useState<SiteThemeSummary | null>(null);
  const [draft, setDraft] = useState<SiteThemeCustomization>({});
  const [savingDraft, setSavingDraft] = useState(false);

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
    setDraft({
      ...existing,
      customSettings: existing.customSettings
        ? { ...existing.customSettings }
        : undefined,
    });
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
            Site Themes
          </Typography.Title>
          <Typography.Text type="secondary">
            Switch your public website theme in one click without changing pages,
            posts, or blocks.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            Refresh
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
            AI Theme Designer
          </Button>
          <Button
            icon={<ImportOutlined />}
            onClick={() => setImportOpen(true)}
          >
            Import Preset
          </Button>
          <Button
            icon={<DownloadOutlined />}
            onClick={() => void handleExportPreset()}
            disabled={!data}
          >
            Export Active
          </Button>
          {activeTheme ? (
            <Button
              type="primary"
              icon={<BgColorsOutlined />}
              onClick={() => openCustomizer(activeTheme)}
            >
              Customize Active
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
                    Active Theme
                  </Tag>
                  <Tag>{activeTheme.category}</Tag>
                  {activeIsCustomized ? <Tag color="blue">Customized</Tag> : null}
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
                    activeCustomization?.canvas ?? activeTheme.tokens.canvas,
                    activeCustomization?.surface ?? activeTheme.tokens.surface,
                    activeCustomization?.accent ?? activeTheme.tokens.accent,
                    activeTheme.tokens.ink,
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
                Live Preview
              </Button>
              <Button
                type="primary"
                icon={<BgColorsOutlined />}
                onClick={() => openCustomizer(activeTheme)}
              >
                Customize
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
          options={CATEGORY_OPTIONS}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search themes..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-64"
        />
      </div>

      {/* Gallery Grid */}
      {filteredThemes.length === 0 ? (
        <Card>
          <Empty description="No themes match your filter." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredThemes.map((theme) => {
            const isActive = data?.activeThemeId === theme.id;
            const custom = data?.customizationsByTheme[theme.id];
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
                          Active
                        </Tag>
                      ) : null}
                      {isCustomized ? (
                        <Tag color="blue" className="m-0">
                          Custom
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
                        custom?.canvas ?? theme.tokens.canvas,
                        custom?.surface ?? theme.tokens.surface,
                        custom?.accent ?? theme.tokens.accent,
                        theme.tokens.ink,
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
                      {theme.layout.colorMode} · {theme.layout.fontPairing}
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
                      Preview
                    </Button>
                    <Button
                      size="small"
                      icon={<BgColorsOutlined />}
                      onClick={() => openCustomizer(theme)}
                    >
                      Customize
                    </Button>
                    {!isActive ? (
                      <Button
                        size="small"
                        type="primary"
                        loading={activatingId === theme.id}
                        onClick={() => void handleActivate(theme.id)}
                        className="ml-auto"
                      >
                        Activate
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
                  Preview: {previewTheme.name}
                </Typography.Text>
                <Tag>{previewTheme.category}</Tag>
                {data?.activeThemeId === previewTheme.id ? (
                  <Tag color="success">Active</Tag>
                ) : null}
              </Space>
              <Space size={8} wrap>
                <Segmented
                  size="small"
                  value={viewport}
                  onChange={(v) => setViewport(v as 'desktop' | 'tablet' | 'mobile')}
                  options={[
                    { label: 'Desktop', value: 'desktop' },
                    { label: 'Tablet', value: 'tablet' },
                    { label: 'Mobile', value: 'mobile' },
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
                  Open Tab ↗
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
                    Activate Theme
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

      {/* Customizer Drawer */}
      <Drawer
        open={Boolean(editingTheme)}
        onClose={() => setEditingTheme(null)}
        title={
          editingTheme ? `Customize: ${editingTheme.name}` : 'Customize Theme'
        }
        size={460}
        extra={
          editingTheme ? (
            <Popconfirm
              title="Reset this theme to its default tokens & layout?"
              onConfirm={() => void handleResetTheme()}
            >
              <Button size="small" icon={<UndoOutlined />} disabled={savingDraft}>
                Reset
              </Button>
            </Popconfirm>
          ) : null
        }
        footer={
          editingTheme ? (
            <div className="flex items-center justify-end gap-2">
              <Button onClick={() => setEditingTheme(null)}>Cancel</Button>
              {data?.activeThemeId !== editingTheme.id ? (
                <Button
                  loading={savingDraft}
                  onClick={() => void handleSaveDraft(false)}
                >
                  Save Draft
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
                  ? 'Activate & Save'
                  : 'Save & Apply'}
              </Button>
            </div>
          ) : null
        }
      >
        {editingTheme ? (
          <div className="space-y-5">
            <ThemeMiniMockup
              theme={editingTheme}
              customization={draft}
              compact
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  Primary Accent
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
                  Canvas
                </Typography.Text>
                <ColorPicker
                  showText
                  value={draft.canvas ?? editingTheme.tokens.canvas}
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
                  Surface
                </Typography.Text>
                <ColorPicker
                  showText
                  value={draft.surface ?? editingTheme.tokens.surface}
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
                  Corner Radius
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
                  Font Pairing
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
                  Color Mode
                </Typography.Text>
                <Select
                  className="w-full"
                  value={draft.colorMode ?? editingTheme.layout.colorMode}
                  options={COLOR_MODE_OPTIONS}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, colorMode: val }))
                  }
                />
              </div>
              <div>
                <Typography.Text className="mb-1 block text-xs font-medium">
                  Header Style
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
                  Card Style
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
                Hero Layout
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
                Section Structure / Layout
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
                  Theme Settings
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
        ) : null}
      </Drawer>

      {/* Import Preset Modal */}
      <Modal
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        title="Import Theme Preset JSON"
        okText="Import Preset"
        confirmLoading={importing}
        onOk={() => void handleImportSubmit()}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            title="Paste a JSON preset exported from rvcms Themes or select a .json file."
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
              Choose JSON File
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
              Activate theme immediately after import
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
            <span>AI Theme Designer</span>
            {aiModel ? <Tag className="m-0 font-mono text-[10px]">{aiModel}</Tag> : null}
          </Space>
        }
        okText="Generate Theme"
        confirmLoading={aiGenerating}
        onOk={() => void handleAiDesignSubmit()}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            title="Describe your brand personality and AI will propose colors, typography, header, hero, and section layout directly inside the Customizer."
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
