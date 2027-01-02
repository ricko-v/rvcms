'use client';

import {
  AimOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  FileOutlined,
  HolderOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons';
import type {
  BaseDocument,
  BlockDefinition,
  FieldDefinition,
  ResolvedLocalizationConfig,
  SchemaCollectionSummary,
} from '@rvcms/core';
import {
  App,
  Button,
  Card,
  ColorPicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
} from 'antd';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';
import { MediaPickerModal } from './media-picker-modal.js';
import { TipTapEditor } from './tiptap-editor.js';

export interface CustomFieldProps {
  field: FieldDefinition;
  value: unknown;
  formValues: Record<string, unknown>;
  error?: string;
  readOnly?: boolean;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  onChange: (value: unknown) => void;
}

export type CustomFieldComponent = ComponentType<CustomFieldProps>;

export type CustomFieldRegistry = Record<string, CustomFieldComponent>;

export interface FieldRendererProps {
  field: FieldDefinition;
  value: unknown;
  formValues: Record<string, unknown>;
  error?: string;
  readOnly?: boolean;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  customFields?: CustomFieldRegistry;
  collections?: SchemaCollectionSummary[];
  localization?: ResolvedLocalizationConfig | null;
  localeBadge?: string;
  activeBlock?: { field: string; index: number } | null;
  onFocusBlock?: (
    fieldName: string,
    index: number,
    scrollPreview?: boolean,
  ) => void;
  onChange: (value: unknown) => void;
}

function humanizeLabel(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function RelationFieldInput({
  relationTo,
  multiple,
  value,
  disabled,
  api,
  supportsPresign,
  collections,
  localization,
  customFields,
  onChange,
}: {
  relationTo: string;
  multiple?: boolean;
  value: unknown;
  disabled?: boolean;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  collections?: SchemaCollectionSummary[];
  localization?: ResolvedLocalizationConfig | null;
  customFields?: CustomFieldRegistry;
  onChange: (value: unknown) => void;
}) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<Array<{ label: string; value: string }>>(
    [],
  );
  const [loading, setLoading] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickValues, setQuickValues] = useState<Record<string, unknown>>({});
  const [quickCreating, setQuickCreating] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  const targetCollection = collections?.find(
    (c) => c.slug === relationTo && !c.system,
  );
  const quickFields = (targetCollection?.fields ?? []).filter(
    (f) =>
      !f.hidden &&
      !f.readOnly &&
      (f.required ||
        (f.type !== 'richtext' && f.type !== 'array' && f.type !== 'blocks')),
  );

  const loadOptions = async (search?: string) => {
    setLoading(true);
    try {
      const res = await api.listDocs(relationTo, {
        limit: 50,
        search: search || undefined,
      });
      setOptions(
        res.docs.map((doc) => ({
          value: doc.id,
          label: String(
            doc.title ?? doc.name ?? doc.email ?? doc.filename ?? doc.slug ?? doc.id,
          ),
        })),
      );
    } catch {
      setOptions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relationTo]);

  const handleQuickCreate = async () => {
    if (!targetCollection) return;
    setQuickCreating(true);
    try {
      const created = await api.createDoc(
        relationTo,
        quickValues,
        localization ? { locale: localization.defaultLocale } : undefined,
      );
      const label = String(
        created.title ??
          created.name ??
          created.slug ??
          created.id,
      );
      setOptions((prev) => [{ value: created.id, label }, ...prev]);
      if (multiple) {
        const current = Array.isArray(value)
          ? value.filter((v): v is string => typeof v === 'string')
          : [];
        onChange([...current, created.id]);
      } else {
        onChange(created.id);
      }
      setQuickOpen(false);
      setQuickValues({});
      setSlugTouched(false);
      message.success(`Created ${targetCollection.label ?? relationTo}`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : `Failed to create ${relationTo}`,
      );
    } finally {
      setQuickCreating(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Select
          showSearch
          allowClear
          filterOption={false}
          loading={loading}
          disabled={disabled}
          mode={multiple ? 'multiple' : undefined}
          placeholder={`Select ${relationTo}...`}
          options={options}
          value={value as string | string[] | undefined}
          onSearch={(q) => void loadOptions(q)}
          onChange={(next) => onChange(next ?? (multiple ? [] : null))}
          className="min-w-0 flex-1"
        />
        {!disabled && targetCollection && (
          <Tooltip title={`Quick create ${targetCollection.label ?? relationTo}`}>
            <Button
              icon={<PlusOutlined />}
              onClick={() => {
                const defaults: Record<string, unknown> = {};
                for (const f of quickFields) {
                  if (f.defaultValue !== undefined) {
                    defaults[f.name] = f.defaultValue;
                  }
                }
                setQuickValues(defaults);
                setSlugTouched(false);
                setQuickOpen(true);
              }}
            />
          </Tooltip>
        )}
      </div>

      {targetCollection && (
        <Modal
          open={quickOpen}
          title={`Quick Create ${targetCollection.label ?? relationTo}`}
          onCancel={() => setQuickOpen(false)}
          onOk={() => void handleQuickCreate()}
          confirmLoading={quickCreating}
          okText={`Create ${targetCollection.label ?? relationTo}`}
          destroyOnHidden
        >
          <div className="space-y-4 pt-2">
            {quickFields.map((qf) => (
              <FieldRenderer
                key={qf.name}
                field={qf}
                value={quickValues[qf.name]}
                formValues={quickValues}
                api={api}
                supportsPresign={supportsPresign}
                customFields={customFields}
                collections={collections}
                localization={localization}
                onChange={(nextVal) => {
                  if (qf.type === 'slug') setSlugTouched(true);
                  setQuickValues((prev) => {
                    const next = { ...prev, [qf.name]: nextVal };
                    if (!slugTouched && typeof nextVal === 'string') {
                      for (const candidate of quickFields) {
                        if (
                          candidate.type === 'slug' &&
                          candidate.from === qf.name
                        ) {
                          next[candidate.name] = slugify(nextVal);
                        }
                      }
                    }
                    return next;
                  });
                }}
              />
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function MediaFieldInput({
  multiple,
  value,
  disabled,
  api,
  supportsPresign,
  onChange,
}: {
  multiple?: boolean;
  value: unknown;
  disabled?: boolean;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  onChange: (value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [previews, setPreviews] = useState<BaseDocument[]>([]);

  const ids = multiple
    ? Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : []
    : typeof value === 'string' && value
      ? [value]
      : [];

  useEffect(() => {
    if (ids.length === 0) {
      setPreviews([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      ids.map((id) => api.getDoc('media', id).catch(() => null)),
    ).then((docs) => {
      if (!cancelled) {
        setPreviews(docs.filter((d): d is BaseDocument => d !== null));
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')]);

  return (
    <div className="space-y-2">
      {previews.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {previews.map((doc) => {
            const isImage =
              typeof doc.mimeType === 'string' &&
              doc.mimeType.startsWith('image/');
            return (
              <div
                key={doc.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-canvas/50 p-2"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-surface">
                  {isImage && typeof doc.url === 'string' ? (
                    <img
                      src={doc.url}
                      alt={String(doc.alt ?? doc.filename ?? '')}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FileOutlined className="opacity-60" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">
                    {String(doc.filename ?? doc.id)}
                  </div>
                  <div className="truncate text-[11px] opacity-60">
                    {String(doc.mimeType ?? '')}
                  </div>
                </div>
                {!disabled && (
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => {
                      if (multiple) {
                        onChange(ids.filter((id) => id !== doc.id));
                      } else {
                        onChange(null);
                      }
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {!disabled && (
        <Button icon={<PictureOutlined />} onClick={() => setOpen(true)}>
          {ids.length > 0 ? 'Change Media' : 'Choose Media'}
        </Button>
      )}

      <MediaPickerModal
        open={open}
        api={api}
        supportsPresign={supportsPresign}
        multiple={multiple}
        selectedIds={ids}
        onClose={() => setOpen(false)}
        onSelect={(docs) => {
          if (multiple) {
            onChange(docs.map((d) => d.id));
          } else {
            onChange(docs[0]?.id ?? null);
          }
        }}
      />
    </div>
  );
}

function JsonFieldInput({
  value,
  disabled,
  placeholder,
  onChange,
}: {
  value: unknown;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: unknown) => void;
}) {
  const [text, setText] = useState<string>(() =>
    value === undefined || value === null ? '' : JSON.stringify(value, null, 2),
  );
  const [valid, setValid] = useState(true);

  useEffect(() => {
    const serialized =
      value === undefined || value === null
        ? ''
        : JSON.stringify(value, null, 2);
    if (serialized !== text) {
      try {
        if (text && JSON.stringify(JSON.parse(text), null, 2) === serialized) {
          return;
        }
      } catch {
        // Keep user input while invalid
      }
      setText(serialized);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="space-y-1">
      <Input.TextArea
        rows={6}
        disabled={disabled}
        placeholder={placeholder ?? '{\n  "key": "value"\n}'}
        className="font-mono text-xs"
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (!next.trim()) {
            setValid(true);
            onChange(null);
            return;
          }
          try {
            const parsed = JSON.parse(next);
            setValid(true);
            onChange(parsed);
          } catch {
            setValid(false);
          }
        }}
      />
      {!valid && (
        <div className="text-xs text-red-500">Invalid JSON syntax</div>
      )}
    </div>
  );
}

function isoToInputValue(iso: unknown, includeTime: boolean): string {
  if (typeof iso !== 'string' || !iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (!includeTime) return datePart;
  return `${datePart}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const BLOCK_CATALOG_META: Record<
  string,
  { description: string; preview: React.ReactNode }
> = {
  hero: {
    description: 'Editorial headline, eyebrow badge, subtitle, and primary CTA.',
    preview: (
      <div className="flex h-full flex-col items-center justify-center gap-1.5 px-3">
        <div className="h-1.5 w-10 rounded-full bg-primary/40" />
        <div className="h-2.5 w-4/5 rounded bg-foreground/70" />
        <div className="h-1.5 w-3/5 rounded bg-foreground/25" />
        <div className="mt-1 h-3 w-12 rounded-full bg-primary" />
      </div>
    ),
  },
  stats: {
    description: 'Horizontal metrics strip highlighting key numbers and proof.',
    preview: (
      <div className="grid h-full grid-cols-3 items-center gap-2 px-3">
        {[0, 1, 2].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1">
            <div className="h-2.5 w-8 rounded bg-primary/80" />
            <div className="h-1 w-10 rounded bg-foreground/25" />
          </div>
        ))}
      </div>
    ),
  },
  features: {
    description: 'Multi-column capability cards with numbered accents.',
    preview: (
      <div className="grid h-full grid-cols-3 gap-1.5 p-2.5">
        {[0, 1, 2].map((n) => (
          <div
            key={n}
            className="flex flex-col justify-center gap-1 rounded border border-border bg-surface p-1.5"
          >
            <div className="h-1.5 w-3 rounded bg-primary/60" />
            <div className="h-1.5 w-full rounded bg-foreground/50" />
            <div className="h-1 w-4/5 rounded bg-foreground/20" />
          </div>
        ))}
      </div>
    ),
  },
  split: {
    description: 'Asymmetric image + narrative text showcase (left or right).',
    preview: (
      <div className="grid h-full grid-cols-2 items-center gap-2 p-2.5">
        <div className="space-y-1">
          <div className="h-1.5 w-8 rounded bg-primary/50" />
          <div className="h-2 w-full rounded bg-foreground/65" />
          <div className="h-1 w-4/5 rounded bg-foreground/25" />
          <div className="h-2.5 w-10 rounded-full bg-primary" />
        </div>
        <div className="h-full rounded bg-foreground/15" />
      </div>
    ),
  },
  testimonials: {
    description: 'Customer and team quotes with author attribution.',
    preview: (
      <div className="grid h-full grid-cols-2 gap-1.5 p-2.5">
        {[0, 1].map((n) => (
          <div
            key={n}
            className="flex flex-col justify-between rounded border border-border bg-surface p-1.5"
          >
            <div className="space-y-1">
              <div className="h-1 w-full rounded bg-foreground/35" />
              <div className="h-1 w-4/5 rounded bg-foreground/25" />
            </div>
            <div className="flex items-center gap-1">
              <div className="h-2.5 w-2.5 rounded-full bg-primary/60" />
              <div className="h-1 w-8 rounded bg-foreground/45" />
            </div>
          </div>
        ))}
      </div>
    ),
  },
  pricing: {
    description: 'Side-by-side plan tiers with featured middle highlight.',
    preview: (
      <div className="grid h-full grid-cols-3 items-end gap-1.5 p-2.5">
        <div className="h-4/5 rounded border border-border bg-surface p-1" />
        <div className="h-full rounded bg-foreground/85 p-1">
          <div className="mx-auto h-1.5 w-6 rounded-full bg-primary" />
        </div>
        <div className="h-4/5 rounded border border-border bg-surface p-1" />
      </div>
    ),
  },
  posts: {
    description: 'Dynamic magazine grid populated from published Posts.',
    preview: (
      <div className="grid h-full grid-cols-3 gap-1.5 p-2.5">
        {[0, 1, 2].map((n) => (
          <div key={n} className="overflow-hidden rounded border border-border bg-surface">
            <div className="h-4 bg-foreground/15" />
            <div className="space-y-1 p-1">
              <div className="h-1 w-full rounded bg-foreground/50" />
              <div className="h-1 w-2/3 rounded bg-foreground/20" />
            </div>
          </div>
        ))}
      </div>
    ),
  },
  faq: {
    description: 'Accessible accordion rows with automatic FAQPage JSON-LD.',
    preview: (
      <div className="flex h-full flex-col justify-center gap-1.5 px-3">
        {[0, 1, 2].map((n) => (
          <div
            key={n}
            className="flex items-center gap-1.5 rounded border border-border bg-surface px-2 py-1"
          >
            <div className="h-1.5 w-1.5 rounded-full bg-primary" />
            <div className="h-1.5 w-4/5 rounded bg-foreground/45" />
          </div>
        ))}
      </div>
    ),
  },
  richtext: {
    description: 'Editorial prose section powered by TipTap rich text.',
    preview: (
      <div className="flex h-full flex-col justify-center gap-1.5 border-l-2 border-primary/50 px-3">
        <div className="h-2 w-2/3 rounded bg-foreground/65" />
        <div className="h-1.5 w-full rounded bg-foreground/25" />
        <div className="h-1.5 w-5/6 rounded bg-foreground/25" />
        <div className="h-1.5 w-3/4 rounded bg-foreground/25" />
      </div>
    ),
  },
  form: {
    description: 'Embed any active dynamic form created in /admin/forms.',
    preview: (
      <div className="mx-auto flex h-full w-3/4 flex-col justify-center gap-1 px-2">
        <div className="h-2.5 w-full rounded border border-border bg-surface" />
        <div className="h-2.5 w-full rounded border border-border bg-surface" />
        <div className="mt-0.5 h-3 w-12 rounded-full bg-primary" />
      </div>
    ),
  },
  cta: {
    description: 'High-contrast dark finale banner with accent action button.',
    preview: (
      <div className="flex h-full flex-col items-center justify-center gap-1.5 rounded bg-foreground/90 px-3">
        <div className="h-2 w-3/4 rounded bg-white/85" />
        <div className="h-1 w-1/2 rounded bg-white/40" />
        <div className="mt-1 h-3 w-14 rounded-full bg-primary" />
      </div>
    ),
  },
  gallery: {
    description: 'Responsive photo & portfolio grid with keyboard lightbox.',
    preview: (
      <div className="grid h-full grid-cols-3 grid-rows-2 gap-1 p-2.5">
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className={`rounded ${n % 2 === 0 ? 'bg-primary/25' : 'bg-foreground/15'}`}
          />
        ))}
      </div>
    ),
  },
};

function MediaUrlFieldInput({
  value,
  disabled,
  placeholder,
  api,
  supportsPresign,
  onChange,
}: {
  value: unknown;
  disabled: boolean;
  placeholder?: string;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  onChange: (value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const strVal = typeof value === 'string' ? value : '';
  const trimmed = strVal.trim();
  const showPreview =
    (trimmed.startsWith('/') &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/\\')) ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://');

  return (
    <div className="space-y-2">
      <Space.Compact className="w-full">
        <Input
          disabled={disabled}
          placeholder={placeholder ?? 'https://... or /api/cms/media/file/...'}
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
        />
        {!disabled && (
          <Button icon={<PictureOutlined />} onClick={() => setOpen(true)}>
            Pick Media
          </Button>
        )}
      </Space.Compact>
      {showPreview && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-canvas/50 p-1.5">
          <img
            src={trimmed}
            alt="Preview"
            className="h-14 w-20 shrink-0 rounded object-cover"
          />
          <span className="truncate font-mono text-[11px] text-foreground/65">
            {strVal}
          </span>
        </div>
      )}
      <MediaPickerModal
        open={open}
        api={api}
        supportsPresign={supportsPresign}
        multiple={false}
        selectedIds={[]}
        onClose={() => setOpen(false)}
        onSelect={(docs) => {
          const url = typeof docs[0]?.url === 'string' ? docs[0].url : '';
          if (url) onChange(url);
          setOpen(false);
        }}
      />
    </div>
  );
}

function getBlockSummary(item: Record<string, unknown>): string {
  for (const key of ['headline', 'heading', 'eyebrow', 'formSlug', 'badge']) {
    const val = item[key];
    if (typeof val === 'string' && val.trim()) {
      const trimmed = val.trim();
      return trimmed.length > 48 ? `${trimmed.slice(0, 47)}…` : trimmed;
    }
  }
  return '';
}

function cloneBlockItem(item: Record<string, unknown>): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(item)) as Record<string, unknown>;
  } catch {
    return { ...item };
  }
}

export function FieldRenderer({
  field,
  value,
  formValues,
  error,
  readOnly = false,
  api,
  supportsPresign,
  customFields,
  collections,
  localization,
  localeBadge,
  activeBlock,
  onFocusBlock,
  onChange,
}: FieldRendererProps) {
  const label = field.label ?? humanizeLabel(field.name);
  const disabled = Boolean(field.readOnly || readOnly);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<number, boolean>>({});
  const [blockPickerOpen, setBlockPickerOpen] = useState(false);
  const blockCardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (
      field.type === 'blocks' &&
      activeBlock &&
      activeBlock.field === field.name
    ) {
      setCollapsedBlocks((prev) =>
        prev[activeBlock.index]
          ? { ...prev, [activeBlock.index]: false }
          : prev,
      );
      const targetEl = blockCardRefs.current[activeBlock.index];
      if (targetEl) {
        requestAnimationFrame(() => {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
    }
  }, [activeBlock, field.name, field.type]);

  const renderControl = () => {
    const customComp = field.admin?.component
      ? customFields?.[field.admin.component]
      : undefined;
    if (customComp) {
      const Custom = customComp;
      return (
        <Custom
          field={field}
          value={value}
          formValues={formValues}
          error={error}
          readOnly={disabled}
          api={api}
          supportsPresign={supportsPresign}
          onChange={onChange}
        />
      );
    }

    switch (field.type) {
      case 'text':
        if (
          field.admin?.component === 'media-url' ||
          /^(imageUrl|mediaUrl|posterUrl|bannerImageUrl|avatarUrl|backgroundImageUrl|thumbnailUrl|logoUrl|faviconUrl)$/i.test(field.name)
        ) {
          return (
            <MediaUrlFieldInput
              value={value}
              disabled={disabled}
              placeholder={field.admin?.placeholder}
              api={api}
              supportsPresign={supportsPresign}
              onChange={onChange}
            />
          );
        }
        if (field.admin?.component === 'color') {
          const hexValue = typeof value === 'string' && value.trim() ? value : '#0f766e';
          return (
            <div className="flex items-center gap-2">
              <ColorPicker
                showText
                disabled={disabled}
                value={hexValue}
                presets={[
                  {
                    label: 'Suggested',
                    colors: [
                      '#0f766e',
                      '#2563eb',
                      '#4f46e5',
                      '#c2410c',
                      '#dc2626',
                      '#0f172a',
                      '#f6f1e9',
                      '#ffffff',
                      '#f4f6f5',
                      '#0b0e11',
                    ],
                  },
                ]}
                onChange={(_color, hex) => onChange(hex)}
              />
              <Input
                disabled={disabled}
                className="max-w-[140px] font-mono text-xs"
                placeholder={field.admin?.placeholder ?? '#0f766e'}
                value={typeof value === 'string' ? value : ''}
                onChange={(e) => onChange(e.target.value)}
              />
            </div>
          );
        }
        return (
          <Input
            disabled={disabled}
            placeholder={field.admin?.placeholder}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );

      case 'textarea':
        return (
          <Input.TextArea
            rows={field.rows ?? 4}
            disabled={disabled}
            placeholder={field.admin?.placeholder}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );

      case 'richtext':
        return (
          <TipTapEditor
            value={value}
            format={field.format ?? 'tiptap-json'}
            readOnly={disabled}
            api={api}
            supportsPresign={supportsPresign}
            onChange={onChange}
          />
        );

      case 'number':
        return (
          <InputNumber
            disabled={disabled}
            min={field.min}
            max={field.max}
            step={field.step ?? (field.integer ? 1 : 0.1)}
            precision={field.integer ? 0 : undefined}
            value={typeof value === 'number' ? value : undefined}
            onChange={(next) => onChange(next ?? null)}
            className="w-full"
          />
        );

      case 'boolean':
        return (
          <Switch
            disabled={disabled}
            checked={Boolean(value)}
            onChange={(checked) => onChange(checked)}
          />
        );

      case 'date': {
        const includeTime = Boolean(field.includeTime);
        return (
          <Input
            type={includeTime ? 'datetime-local' : 'date'}
            disabled={disabled}
            value={isoToInputValue(value, includeTime)}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) {
                onChange(null);
                return;
              }
              const parsed = new Date(raw);
              if (!Number.isNaN(parsed.getTime())) {
                onChange(parsed.toISOString());
              }
            }}
          />
        );
      }

      case 'select':
        return (
          <Select
            showSearch
            allowClear={!field.required}
            disabled={disabled}
            mode={field.multiple ? 'multiple' : undefined}
            placeholder={field.admin?.placeholder ?? `Select ${label}...`}
            options={[...field.options]}
            value={value as string | string[] | undefined}
            onChange={(next) => onChange(next ?? (field.multiple ? [] : null))}
            className="w-full"
          />
        );

      case 'slug':
        return (
          <Space.Compact className="w-full">
            <Input
              disabled={disabled}
              className="font-mono text-sm"
              placeholder={field.admin?.placeholder ?? 'auto-generated-slug'}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => onChange(e.target.value)}
            />
            {field.from && !disabled && (
              <Button
                icon={<ReloadOutlined />}
                title={`Generate from ${field.from}`}
                onClick={() => {
                  const source = formValues[field.from!];
                  if (typeof source === 'string') {
                    onChange(slugify(source));
                  }
                }}
              >
                Auto
              </Button>
            )}
          </Space.Compact>
        );

      case 'media':
        return (
          <MediaFieldInput
            multiple={field.multiple}
            value={value}
            disabled={disabled}
            api={api}
            supportsPresign={supportsPresign}
            onChange={onChange}
          />
        );

      case 'relation':
        return (
          <RelationFieldInput
            relationTo={field.relationTo}
            multiple={field.multiple}
            value={value}
            disabled={disabled}
            api={api}
            supportsPresign={supportsPresign}
            collections={collections}
            localization={localization}
            customFields={customFields}
            onChange={onChange}
          />
        );

      case 'json':
        return (
          <JsonFieldInput
            value={value}
            disabled={disabled}
            placeholder={field.admin?.placeholder}
            onChange={onChange}
          />
        );

      case 'array': {
        const items = Array.isArray(value)
          ? (value as Array<Record<string, unknown>>)
          : [];
        const updateItem = (idx: number, patch: Record<string, unknown>) => {
          onChange(
            items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
          );
        };
        const moveItem = (from: number, to: number) => {
          if (to < 0 || to >= items.length) return;
          const copy = [...items];
          const [moved] = copy.splice(from, 1);
          copy.splice(to, 0, moved!);
          onChange(copy);
        };

        return (
          <div className="space-y-3">
            {items.map((item, idx) => (
              <div
                key={idx}
                draggable={!disabled}
                onDragStart={(e) => {
                  if (disabled) return;
                  setDragIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (disabled || dragIdx === null) return;
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIdx === idx) setDragOverIdx(null);
                }}
                onDrop={(e) => {
                  if (disabled || dragIdx === null) return;
                  e.preventDefault();
                  if (dragIdx !== idx) moveItem(dragIdx, idx);
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                className={`rounded-lg transition ${
                  dragOverIdx === idx && dragIdx !== idx
                    ? 'ring-2 ring-primary/40'
                    : ''
                } ${dragIdx === idx ? 'opacity-60' : ''}`}
              >
              <Card
                size="small"
                title={
                  <Space size={6}>
                    {!disabled && (
                      <HolderOutlined className="cursor-grab opacity-50 active:cursor-grabbing" />
                    )}
                    <span>Item #{idx + 1}</span>
                  </Space>
                }
                extra={
                  !disabled && (
                    <Space size={4}>
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowUpOutlined />}
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, idx - 1)}
                      />
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowDownOutlined />}
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, idx + 1)}
                      />
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() =>
                          onChange(items.filter((_, i) => i !== idx))
                        }
                      />
                    </Space>
                  )
                }
              >
                <div className="space-y-4">
                  {field.fields.map((child) => (
                    <FieldRenderer
                      key={child.name}
                      field={child}
                      value={item[child.name]}
                      formValues={item}
                      api={api}
                      supportsPresign={supportsPresign}
                      customFields={customFields}
                      collections={collections}
                      localization={localization}
                      onChange={(nextVal) =>
                        updateItem(idx, { [child.name]: nextVal })
                      }
                    />
                  ))}
                </div>
              </Card>
              </div>
            ))}

            {!disabled && (
              <Button
                block
                type="dashed"
                icon={<PlusOutlined />}
                onClick={() => onChange([...items, {}])}
              >
                Add {label} Item
              </Button>
            )}
          </div>
        );
      }

      case 'blocks': {
        const items = Array.isArray(value)
          ? (value as Array<Record<string, unknown>>)
          : [];
        const blockMap = new Map<string, BlockDefinition>(
          field.blocks.map((b) => [b.type, b]),
        );
        const updateBlock = (idx: number, patch: Record<string, unknown>) => {
          onChange(
            items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
          );
        };
        const moveBlock = (from: number, to: number) => {
          if (to < 0 || to >= items.length) return;
          const copy = [...items];
          const [moved] = copy.splice(from, 1);
          copy.splice(to, 0, moved!);
          onChange(copy);
        };
        const duplicateBlock = (idx: number) => {
          const source = items[idx];
          if (!source) return;
          const copy = [...items];
          copy.splice(idx + 1, 0, cloneBlockItem(source));
          onChange(copy);
        };
        const allCollapsed =
          items.length > 0 && items.every((_, i) => Boolean(collapsedBlocks[i]));
        const toggleAllCollapsed = () => {
          if (allCollapsed) {
            setCollapsedBlocks({});
          } else {
            const next: Record<number, boolean> = {};
            items.forEach((_, i) => {
              next[i] = true;
            });
            setCollapsedBlocks(next);
          }
        };

        return (
          <div className="space-y-3">
            {items.length > 1 && (
              <div className="flex items-center justify-between text-xs text-foreground/65">
                <span className="font-mono">{items.length} block(s)</span>
                <Button size="small" type="text" onClick={toggleAllCollapsed}>
                  {allCollapsed ? 'Expand All' : 'Collapse All'}
                </Button>
              </div>
            )}

            {items.map((item, idx) => {
              const blockType = String(item.blockType ?? '');
              const def = blockMap.get(blockType);
              const isCollapsed = Boolean(collapsedBlocks[idx]);
              const isActiveBlock =
                activeBlock?.field === field.name &&
                activeBlock?.index === idx;
              const summary = getBlockSummary(item);
              return (
                <div
                  key={idx}
                  ref={(el) => {
                    blockCardRefs.current[idx] = el;
                  }}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    if (disabled) return;
                    setDragIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    if (disabled || dragIdx === null) return;
                    e.preventDefault();
                    setDragOverIdx(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIdx === idx) setDragOverIdx(null);
                  }}
                  onDrop={(e) => {
                    if (disabled || dragIdx === null) return;
                    e.preventDefault();
                    if (dragIdx !== idx) moveBlock(dragIdx, idx);
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  className={`rounded-lg transition ${
                    isActiveBlock
                      ? 'ring-2 ring-primary/60'
                      : dragOverIdx === idx && dragIdx !== idx
                        ? 'ring-2 ring-primary/40'
                        : ''
                  } ${dragIdx === idx ? 'opacity-60' : ''}`}
                >
                  <Card
                    size="small"
                    styles={isCollapsed ? { body: { display: 'none' } } : undefined}
                    title={
                      <div
                        className="flex min-w-0 cursor-pointer items-center gap-2"
                        onClick={() => onFocusBlock?.(field.name, idx, true)}
                      >
                        {!disabled && (
                          <HolderOutlined className="cursor-grab opacity-50 active:cursor-grabbing" />
                        )}
                        <Button
                          size="small"
                          type="text"
                          aria-label={isCollapsed ? 'Expand block' : 'Collapse block'}
                          icon={
                            isCollapsed ? <RightOutlined /> : <DownOutlined />
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            setCollapsedBlocks((prev) => ({
                              ...prev,
                              [idx]: !prev[idx],
                            }));
                            onFocusBlock?.(field.name, idx, true);
                          }}
                        />
                        <Tag color="processing" className="m-0">
                          {def?.label ?? blockType}
                        </Tag>
                        <span className="truncate text-xs font-normal opacity-65">
                          {summary || `Block #${idx + 1}`}
                        </span>
                      </div>
                    }
                    extra={
                      <Space size={2}>
                        {onFocusBlock && (
                          <Tooltip title="Locate in Live Preview">
                            <Button
                              size="small"
                              type={isActiveBlock ? 'primary' : 'text'}
                              icon={<AimOutlined />}
                              aria-label="Locate in Live Preview"
                              onClick={() =>
                                onFocusBlock(field.name, idx, true)
                              }
                            />
                          </Tooltip>
                        )}
                        {!disabled && (
                          <>
                            <Tooltip title="Move up">
                              <Button
                                size="small"
                                type="text"
                                icon={<ArrowUpOutlined />}
                                disabled={idx === 0}
                                onClick={() => moveBlock(idx, idx - 1)}
                              />
                            </Tooltip>
                            <Tooltip title="Move down">
                              <Button
                                size="small"
                                type="text"
                                icon={<ArrowDownOutlined />}
                                disabled={idx === items.length - 1}
                                onClick={() => moveBlock(idx, idx + 1)}
                              />
                            </Tooltip>
                            <Tooltip title="Duplicate block">
                              <Button
                                size="small"
                                type="text"
                                icon={<CopyOutlined />}
                                onClick={() => duplicateBlock(idx)}
                              />
                            </Tooltip>
                            <Tooltip title="Remove block">
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() =>
                                  onChange(items.filter((_, i) => i !== idx))
                                }
                              />
                            </Tooltip>
                          </>
                        )}
                      </Space>
                    }
                  >
                    <div className="space-y-4">
                      {(def?.fields ?? []).map((child) => (
                        <FieldRenderer
                          key={child.name}
                          field={child}
                          value={item[child.name]}
                          formValues={item}
                          api={api}
                          supportsPresign={supportsPresign}
                          customFields={customFields}
                          collections={collections}
                          localization={localization}
                          onChange={(nextVal) =>
                            updateBlock(idx, { [child.name]: nextVal })
                          }
                        />
                      ))}
                    </div>
                  </Card>
                </div>
              );
            })}

            {!disabled && (
              <>
                <Button
                  block
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => setBlockPickerOpen(true)}
                >
                  Add Block
                </Button>
                <Modal
                  title="Add Page Section Block"
                  open={blockPickerOpen}
                  onCancel={() => setBlockPickerOpen(false)}
                  footer={null}
                  width={720}
                  destroyOnHidden
                >
                  <div className="grid gap-3 pt-2 sm:grid-cols-2 md:grid-cols-3">
                    {field.blocks.map((block) => {
                      const meta = BLOCK_CATALOG_META[block.type];
                      return (
                        <button
                          key={block.type}
                          type="button"
                          onClick={() => {
                            const nextIdx = items.length;
                            onChange([...items, { blockType: block.type }]);
                            setBlockPickerOpen(false);
                            onFocusBlock?.(field.name, nextIdx, false);
                          }}
                          className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition hover:border-primary hover:shadow-sm"
                        >
                          <div className="h-20 w-full border-b border-border bg-canvas">
                            {meta?.preview ?? (
                              <div className="flex h-full items-center justify-center font-mono text-[11px] uppercase opacity-50">
                                {block.type}
                              </div>
                            )}
                          </div>
                          <div className="space-y-1 p-3">
                            <div className="text-sm font-semibold text-foreground group-hover:text-primary">
                              {block.label ?? block.type}
                            </div>
                            <p className="m-0 text-xs leading-snug text-foreground/60">
                              {meta?.description ??
                                `Insert a ${block.label ?? block.type} block.`}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Modal>
              </>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
          <span>
            {label}
            {field.required && <span className="ml-1 text-red-500">*</span>}
          </span>
          {localeBadge && (
            <Tag className="m-0 font-mono text-[10px] uppercase">
              {localeBadge}
            </Tag>
          )}
        </label>
        {field.type === 'boolean' && renderControl()}
      </div>
      {field.description && (
        <p className="m-0 text-xs text-foreground/60">{field.description}</p>
      )}
      {field.type !== 'boolean' && renderControl()}
      {error && <div className="text-xs text-red-500">{error}</div>}
    </div>
  );
}
