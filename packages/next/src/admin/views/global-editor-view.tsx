'use client';

import { GlobalOutlined, SaveOutlined } from '@ant-design/icons';
import type {
  FieldDefinition,
  GlobalPermissions,
  ResolvedLocalizationConfig,
  SchemaCollectionSummary,
  SchemaGlobalSummary,
} from '@rvcms/core';
import { App, Button, Card, Segmented, Space, Spin, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import {
  FieldRenderer,
  type CustomFieldRegistry,
} from '../components/field-renderer.js';
import { ApiRequestError, type RVCMSApiClient } from '../lib/api-client.js';

export interface GlobalEditorViewProps {
  api: RVCMSApiClient;
  globalConfig: SchemaGlobalSummary;
  collections?: SchemaCollectionSummary[];
  permissions?: GlobalPermissions;
  supportsPresign: boolean;
  customFields?: CustomFieldRegistry;
  localization?: ResolvedLocalizationConfig | null;
}

export function GlobalEditorView({
  api,
  globalConfig,
  collections,
  permissions,
  supportsPresign,
  customFields,
  localization,
}: GlobalEditorViewProps) {
  const { message } = App.useApp();
  const canUpdate = permissions?.update ?? true;
  const hasLocalizedFields = Boolean(
    localization && globalConfig.fields.some((f) => f.localized),
  );
  const defaultLocale = localization?.defaultLocale ?? 'en';
  const localeSet = new Set(localization?.locales.map((l) => l.code) ?? []);
  const [activeLocale, setActiveLocale] = useState<string>(defaultLocale);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const readFieldValue = (field: FieldDefinition): unknown => {
    const raw = values[field.name];
    if (!hasLocalizedFields || !field.localized) return raw;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const keys = Object.keys(raw);
      if (keys.length > 0 && keys.every((k) => localeSet.has(k))) {
        return (raw as Record<string, unknown>)[activeLocale];
      }
    }
    return activeLocale === defaultLocale ? raw : undefined;
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getGlobal(
        globalConfig.slug,
        hasLocalizedFields ? { locale: 'all' } : undefined,
      )
      .then((data) => {
        if (!cancelled) setValues(data ?? {});
      })
      .catch((err) => {
        if (!cancelled) {
          message.error(
            err instanceof Error ? err.message : 'Failed to load global',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, globalConfig.slug, hasLocalizedFields, message]);

  const handleSave = async () => {
    setSaving(true);
    setErrors({});
    try {
      const updated = await api.updateGlobal(
        globalConfig.slug,
        values,
        hasLocalizedFields ? { locale: 'all' } : undefined,
      );
      setValues(updated);
      message.success('Saved');
    } catch (err) {
      if (err instanceof ApiRequestError && err.issues.length > 0) {
        const map: Record<string, string> = {};
        for (const issue of err.issues) {
          if (issue.path) map[issue.path] = issue.message;
        }
        setErrors(map);
      } else {
        message.error(err instanceof Error ? err.message : 'Failed to save');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
              {globalConfig.label ?? globalConfig.slug}
            </Typography.Title>
            {!canUpdate && <Tag>Read-only</Tag>}
          </div>
          {globalConfig.description && (
            <Typography.Text type="secondary">
              {globalConfig.description}
            </Typography.Text>
          )}
        </div>
        <Space wrap>
          {hasLocalizedFields && localization && (
            <Space size={6}>
              <GlobalOutlined className="opacity-60" />
              <Segmented
                size="small"
                value={activeLocale}
                onChange={(val) => setActiveLocale(String(val))}
                options={localization.locales.map((l) => ({
                  label: l.code.toUpperCase(),
                  value: l.code,
                }))}
              />
            </Space>
          )}
          {canUpdate && (
            <Button
              type="primary"
              icon={<SaveOutlined />}
              loading={saving}
              onClick={() => void handleSave()}
            >
              Save Changes
            </Button>
          )}
        </Space>
      </div>

      <Card className="border-border">
        <div className="space-y-5">
          {globalConfig.fields.map((f) => (
            <FieldRenderer
              key={hasLocalizedFields && f.localized ? `${f.name}:${activeLocale}` : f.name}
              field={f}
              value={readFieldValue(f)}
              formValues={values}
              error={errors[f.name]}
              readOnly={!canUpdate}
              api={api}
              supportsPresign={supportsPresign}
              customFields={customFields}
              collections={collections}
              localization={localization}
              localeBadge={hasLocalizedFields && f.localized ? activeLocale : undefined}
              onChange={(val) => {
                setValues((prev) => {
                  if (hasLocalizedFields && f.localized) {
                    const cur = prev[f.name];
                    const baseMap =
                      cur &&
                      typeof cur === 'object' &&
                      !Array.isArray(cur) &&
                      Object.keys(cur).every((k) => localeSet.has(k))
                        ? { ...(cur as Record<string, unknown>) }
                        : cur !== undefined && cur !== null
                          ? { [defaultLocale]: cur }
                          : {};
                    baseMap[activeLocale] = val;
                    return { ...prev, [f.name]: baseMap };
                  }
                  return { ...prev, [f.name]: val };
                });
              }}
            />
          ))}
        </div>
      </Card>
    </div>
  );
}
