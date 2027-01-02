'use client';

import {
  CheckCircleFilled,
  RocketOutlined,
  SkinOutlined,
} from '@ant-design/icons';
import type { UserPermissionsMap } from '@rvcms/core';
import {
  Alert,
  App,
  Checkbox,
  Input,
  Modal,
  Segmented,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useAdminUiPrefs } from '../lib/admin-ui-prefs.js';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import {
  buildStarterGlobalPayload,
  buildStarterPagePayload,
  buildStarterPostPayload,
  STARTER_PRESETS,
  type StarterContentLocale,
  type StarterPresetId,
} from '../lib/starter-presets.js';

export interface StarterWizardModalProps {
  open: boolean;
  onClose: () => void;
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  permissions?: UserPermissionsMap;
  hasExistingHomePage: boolean;
  existingHomePageId: string | null;
  onApplied: (result: { pageId: string; collectionSlug: string }) => void;
}

export function StarterWizardModal({
  open,
  onClose,
  api,
  schema,
  permissions,
  hasExistingHomePage,
  existingHomePageId,
  onApplied,
}: StarterWizardModalProps) {
  const { message } = App.useApp();
  const { locale } = useAdminUiPrefs();
  const isId = locale === 'id';

  const [selectedId, setSelectedId] = useState<StarterPresetId>('company-profile');
  const [contentLocale, setContentLocale] = useState<StarterContentLocale>(locale);
  const [businessName, setBusinessName] = useState('');
  const [tagline, setTagline] = useState('');
  const [applyTheme, setApplyTheme] = useState(true);
  const [updateSettings, setUpdateSettings] = useState(true);
  const [createSamplePost, setCreateSamplePost] = useState(true);
  const [replaceExistingHome, setReplaceExistingHome] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (open) {
      setContentLocale(locale);
      setReplaceExistingHome(false);
    }
  }, [open, locale]);

  const selectedPreset =
    STARTER_PRESETS.find((p) => p.id === selectedId) ?? STARTER_PRESETS[0]!;
  const presetCopy = selectedPreset.copy[contentLocale];

  const pageCollection = schema.collections.find((c) => c.slug === 'pages');
  const postCollection = schema.collections.find((c) => c.slug === 'posts');
  const siteSettingsGlobal = schema.globals.find((g) => g.slug === 'site_settings');

  const canManageTheme = Boolean(permissions?.system?.theme);
  const canUpdateGlobal = Boolean(
    siteSettingsGlobal &&
      (permissions?.globals[siteSettingsGlobal.slug]?.update ?? true),
  );
  const canCreatePost = Boolean(
    postCollection && (permissions?.collections[postCollection.slug]?.create ?? true),
  );
  const themeExists = schema.siteThemes.some(
    (t) => t.id === selectedPreset.recommendedThemeId,
  );

  const handleApply = async () => {
    if (!pageCollection) {
      message.error(
        isId
          ? 'Koleksi "pages" tidak ditemukan.'
          : 'Collection "pages" was not found.',
      );
      return;
    }

    setApplying(true);
    try {
      const targetLocale = schema.localization?.defaultLocale;
      const localeOpt = targetLocale ? { locale: targetLocale } : undefined;
      const suffix = Date.now().toString(36).slice(-5);

      if (updateSettings && canUpdateGlobal && siteSettingsGlobal) {
        const globalPayload = buildStarterGlobalPayload({
          preset: selectedPreset,
          businessName,
          tagline,
          contentLocale,
          globalConfig: siteSettingsGlobal,
        });
        if (Object.keys(globalPayload).length > 0) {
          await api.updateGlobal(
            siteSettingsGlobal.slug,
            globalPayload,
            localeOpt,
          );
        }
      }

      if (applyTheme && canManageTheme && themeExists) {
        await api.updateSiteTheme({
          activeThemeId: selectedPreset.recommendedThemeId,
        });
      }

      let pageId = '';
      if (hasExistingHomePage && replaceExistingHome && existingHomePageId) {
        const updatePayload = buildStarterPagePayload({
          preset: selectedPreset,
          businessName,
          tagline,
          contentLocale,
          pageCollection,
          slug: 'home',
          status: 'published',
        });
        const updated = await api.updateDoc(
          pageCollection.slug,
          existingHomePageId,
          updatePayload,
          localeOpt,
        );
        pageId = updated.id;
      } else {
        const nextSlug = hasExistingHomePage
          ? `home-${selectedPreset.id}-${suffix}`
          : 'home';
        const nextStatus = hasExistingHomePage ? 'draft' : 'published';
        const createPayload = buildStarterPagePayload({
          preset: selectedPreset,
          businessName,
          tagline,
          contentLocale,
          pageCollection,
          slug: nextSlug,
          status: nextStatus,
        });
        const created = await api.createDoc(
          pageCollection.slug,
          createPayload,
          localeOpt,
        );
        pageId = created.id;
      }

      if (createSamplePost && canCreatePost && postCollection) {
        try {
          const postPayload = buildStarterPostPayload({
            preset: selectedPreset,
            businessName,
            contentLocale,
            postCollection,
            slugSuffix: suffix,
          });
          await api.createDoc(postCollection.slug, postPayload, localeOpt);
        } catch {
          // Non-fatal if sample post collides or fails custom required fields
        }
      }

      message.success(
        isId
          ? `Template "${presetCopy.name}" berhasil diterapkan!`
          : `Starter "${presetCopy.name}" applied successfully!`,
      );
      onClose();
      onApplied({ pageId, collectionSlug: pageCollection.slug });
    } catch (err) {
      message.error(
        err instanceof Error
          ? err.message
          : isId
            ? 'Gagal menerapkan template bisnis.'
            : 'Failed to apply business starter.',
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={() => void handleApply()}
      confirmLoading={applying}
      okText={isId ? 'Terapkan Template' : 'Apply Starter'}
      cancelText={isId ? 'Batal' : 'Cancel'}
      width={780}
      title={
        <Space size={8}>
          <RocketOutlined className="text-primary" />
          <span>
            {isId
              ? '1-Klik Template Bisnis (Zero Blank Screen)'
              : '1-Click Business Starters'}
          </span>
        </Space>
      }
    >
      <div className="space-y-5 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography.Text type="secondary" className="text-sm">
            {isId
              ? 'Pilih jenis bisnis Anda untuk mengisi halaman utama, tema, dan konten contoh dalam 1 klik.'
              : 'Pick your business type to populate your homepage, theme, and sample content in one click.'}
          </Typography.Text>
          <Segmented
            size="small"
            value={contentLocale}
            onChange={(v) => setContentLocale(v === 'id' ? 'id' : 'en')}
            options={[
              { label: 'Konten ID', value: 'id' },
              { label: 'Content EN', value: 'en' },
            ]}
          />
        </div>

        {/* 2x2 Preset Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STARTER_PRESETS.map((preset) => {
            const copy = preset.copy[contentLocale];
            const active = preset.id === selectedId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedId(preset.id)}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                  active
                    ? 'border-primary ring-2 ring-primary/20'
                    : 'border-border hover:border-primary/60'
                }`}
              >
                <div
                  className="flex h-11 items-center justify-between px-3.5"
                  style={{ background: preset.canvasColor }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ background: preset.accentColor }}
                    />
                    <span
                      className="rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                      style={{
                        background: preset.surfaceColor,
                        color: preset.accentColor,
                        border: `1px solid ${preset.accentColor}33`,
                      }}
                    >
                      {copy.badge}
                    </span>
                  </div>
                  {active ? (
                    <CheckCircleFilled className="text-base text-primary" />
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col gap-2 bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {copy.name}
                    </span>
                  </div>
                  <p className="m-0 text-xs text-foreground/65">
                    {copy.description}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
                    <Tag
                      icon={<SkinOutlined />}
                      className="m-0 font-mono text-[10px]"
                    >
                      {preset.recommendedThemeId}
                    </Tag>
                    <Tag className="m-0 text-[10px]">
                      {preset.sectionLabels.length}{' '}
                      {isId ? 'bagian' : 'sections'}
                    </Tag>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Brand Identity Inputs */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {isId ? 'Nama Bisnis / Website' : 'Business / Website Name'}
            </label>
            <Input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder={presetCopy.brandPlaceholder}
              maxLength={80}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {isId ? 'Tagline Singkat (opsional)' : 'Short Tagline (optional)'}
            </label>
            <Input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder={presetCopy.tagline}
              maxLength={160}
            />
          </div>
        </div>

        {/* Safe Apply Options */}
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-canvas/50 p-3.5">
          {canManageTheme && themeExists && (
            <Checkbox
              checked={applyTheme}
              onChange={(e) => setApplyTheme(e.target.checked)}
            >
              {isId
                ? `Aktifkan tema rekomendasi (${selectedPreset.recommendedThemeId})`
                : `Activate recommended theme (${selectedPreset.recommendedThemeId})`}
            </Checkbox>
          )}
          {canUpdateGlobal && (
            <Checkbox
              checked={updateSettings}
              onChange={(e) => setUpdateSettings(e.target.checked)}
            >
              {isId
                ? 'Perbarui Identitas Website (Site Settings)'
                : 'Update Site Settings (name, tagline, CTA & footer)'}
            </Checkbox>
          )}
          {canCreatePost && (
            <Checkbox
              checked={createSamplePost}
              onChange={(e) => setCreateSamplePost(e.target.checked)}
            >
              {isId
                ? 'Tambahkan 1 artikel contoh siap edit'
                : 'Add 1 editable sample article'}
            </Checkbox>
          )}
          {hasExistingHomePage && (
            <Checkbox
              checked={replaceExistingHome}
              onChange={(e) => setReplaceExistingHome(e.target.checked)}
            >
              {isId
                ? 'Ganti isi halaman utama (home) yang sudah ada'
                : 'Replace existing "home" page content'}
            </Checkbox>
          )}
        </div>

        {hasExistingHomePage && !replaceExistingHome && (
          <Alert
            type="info"
            showIcon
            title={
              isId
                ? 'Aman: halaman "home" Anda tidak akan ditimpa. Template baru akan dibuat sebagai Draf terpisah untuk Anda tinjau.'
                : 'Safe mode: your existing "home" page stays untouched. The starter will be created as a separate Draft page.'
            }
          />
        )}
      </div>
    </Modal>
  );
}
