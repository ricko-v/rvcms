'use client';

import { BgColorsOutlined, ReloadOutlined } from '@ant-design/icons';
import type { AdminThemeCustomization } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  ColorPicker,
  Divider,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useRVCMSTheme } from '../theme/theme-provider.js';

const ACCENT_PRESETS = [
  '#0f766e',
  '#2563eb',
  '#4f46e5',
  '#7c3aed',
  '#be123c',
  '#d97706',
  '#059669',
];

const RADIUS_OPTIONS = [
  { label: 'Sharp (4px)', value: 4 },
  { label: 'Default (8px)', value: 8 },
  { label: 'Soft (12px)', value: 12 },
  { label: 'Rounded (16px)', value: 16 },
];

export interface AdminAppearanceModalProps {
  open: boolean;
  onClose: () => void;
  defaultBrandTitle: string;
}

export function AdminAppearanceModal({
  open,
  onClose,
  defaultBrandTitle,
}: AdminAppearanceModalProps) {
  const { message } = App.useApp();
  const {
    themeKey,
    presets,
    customization,
    savingTheme,
    setPreviewCustomization,
    saveAppearance,
  } = useRVCMSTheme();

  const [draftTheme, setDraftTheme] = useState<string>(themeKey);
  const [draft, setDraft] = useState<AdminThemeCustomization>(customization);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftTheme(themeKey);
      setDraft(customization);
      setPreviewCustomization(customization);
    } else {
      setPreviewCustomization(null);
    }
  }, [open, themeKey, customization, setPreviewCustomization]);

  const updateDraft = (patch: Partial<AdminThemeCustomization>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      setPreviewCustomization(next);
      return next;
    });
  };

  const handleCancel = () => {
    setPreviewCustomization(null);
    onClose();
  };

  const handleSave = async () => {
    setSubmitting(true);
    try {
      await saveAppearance({
        theme: draftTheme,
        customization: {
          primaryColor: draft.primaryColor || null,
          borderRadius:
            typeof draft.borderRadius === 'number' ? draft.borderRadius : null,
          siderBg: draft.siderBg || null,
          headerBg: draft.headerBg || null,
          brandTitle: draft.brandTitle?.trim() || null,
          brandLogo: draft.brandLogo?.trim() || null,
        },
      });
      message.success('Admin appearance saved to database');
      onClose();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save admin appearance',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    setSubmitting(true);
    try {
      await saveAppearance({
        theme: draftTheme,
        resetCustomization: true,
      });
      setDraft({});
      message.success('Admin appearance reset to preset defaults');
      onClose();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to reset admin appearance',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={
        <Space size={8}>
          <BgColorsOutlined className="text-primary" />
          <span>Admin UI Appearance</span>
        </Space>
      }
      onCancel={handleCancel}
      destroyOnHidden
      width={520}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void handleReset()}
            loading={submitting || savingTheme}
          >
            Reset Defaults
          </Button>
          <Space>
            <Button onClick={handleCancel}>Cancel</Button>
            <Button
              type="primary"
              loading={submitting || savingTheme}
              onClick={() => void handleSave()}
            >
              Save Appearance
            </Button>
          </Space>
        </div>
      }
    >
      <div className="space-y-4 pt-2">
        <Alert
          type="info"
          showIcon
          title="These settings only affect the Admin UI (/admin) and are stored separately from your public site_settings."
        />

        <div>
          <Typography.Text strong className="mb-1.5 block text-xs">
            Base Theme Preset
          </Typography.Text>
          <Select
            className="w-full"
            value={draftTheme}
            onChange={(val) => setDraftTheme(val)}
            options={Object.entries(presets).map(([key, preset]) => ({
              value: key,
              label: preset.label,
            }))}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <Typography.Text strong className="text-xs">
              Primary Accent Color
            </Typography.Text>
            {draft.primaryColor && (
              <Button
                type="link"
                size="small"
                className="h-auto p-0 text-xs"
                onClick={() => updateDraft({ primaryColor: null })}
              >
                Use preset default
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ColorPicker
              showText
              value={draft.primaryColor ?? undefined}
              onChange={(color) =>
                updateDraft({ primaryColor: color.toHexString() })
              }
              presets={[{ label: 'Quick Accents', colors: ACCENT_PRESETS }]}
            />
            <div className="flex items-center gap-1.5">
              {ACCENT_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => updateDraft({ primaryColor: hex })}
                  className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                    draft.primaryColor?.toLowerCase() === hex.toLowerCase()
                      ? 'border-foreground ring-2 ring-primary/40'
                      : 'border-border'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <Typography.Text strong className="text-xs">
              Corner Radius
            </Typography.Text>
            {typeof draft.borderRadius === 'number' && (
              <Button
                type="link"
                size="small"
                className="h-auto p-0 text-xs"
                onClick={() => updateDraft({ borderRadius: null })}
              >
                Reset
              </Button>
            )}
          </div>
          <Segmented
            block
            value={typeof draft.borderRadius === 'number' ? draft.borderRadius : 8}
            onChange={(val) => updateDraft({ borderRadius: Number(val) })}
            options={RADIUS_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <Typography.Text strong className="text-xs">
                Sidebar Background
              </Typography.Text>
              {draft.siderBg && (
                <Button
                  type="link"
                  size="small"
                  className="h-auto p-0 text-xs"
                  onClick={() => updateDraft({ siderBg: null })}
                >
                  Clear
                </Button>
              )}
            </div>
            <ColorPicker
              showText
              value={draft.siderBg ?? undefined}
              onChange={(color) =>
                updateDraft({ siderBg: color.toHexString() })
              }
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <Typography.Text strong className="text-xs">
                Header Background
              </Typography.Text>
              {draft.headerBg && (
                <Button
                  type="link"
                  size="small"
                  className="h-auto p-0 text-xs"
                  onClick={() => updateDraft({ headerBg: null })}
                >
                  Clear
                </Button>
              )}
            </div>
            <ColorPicker
              showText
              value={draft.headerBg ?? undefined}
              onChange={(color) =>
                updateDraft({ headerBg: color.toHexString() })
              }
            />
          </div>
        </div>

        <Divider className="my-2" />

        <div className="grid grid-cols-1 gap-3">
          <div>
            <Typography.Text strong className="mb-1 block text-xs">
              Admin Brand Title (optional)
            </Typography.Text>
            <Input
              placeholder={defaultBrandTitle}
              value={draft.brandTitle ?? ''}
              onChange={(e) => updateDraft({ brandTitle: e.target.value })}
            />
          </div>
          <div>
            <Typography.Text strong className="mb-1 block text-xs">
              Admin Logo URL (optional)
            </Typography.Text>
            <Input
              placeholder="/api/cms/media/file/... or https://..."
              value={draft.brandLogo ?? ''}
              onChange={(e) => updateDraft({ brandLogo: e.target.value })}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
