'use client';

import {
  ArrowLeftOutlined,
  CheckOutlined,
  CommentOutlined,
  CopyOutlined,
  DeleteOutlined,
  DesktopOutlined,
  EyeOutlined,
  GlobalOutlined,
  HistoryOutlined,
  MobileOutlined,
  ReloadOutlined,
  SaveOutlined,
  SplitCellsOutlined,
  TabletOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type {
  AuthUser,
  BaseDocument,
  CollectionPermissions,
  FieldDefinition,
  ResolvedLocalizationConfig,
  SchemaCollectionSummary,
} from '@rvcms/core';
import {
  App,
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  Popconfirm,
  Segmented,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import {
  FieldRenderer,
  type CustomFieldRegistry,
} from '../components/field-renderer.js';
import { ApiRequestError, type RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';

export interface DocumentEditorViewProps {
  api: RVCMSApiClient;
  collection: SchemaCollectionSummary;
  collections?: SchemaCollectionSummary[];
  docId?: string;
  currentUser?: AuthUser;
  permissions?: CollectionPermissions;
  canManageRedirects?: boolean;
  supportsPresign: boolean;
  customFields?: CustomFieldRegistry;
  localization?: ResolvedLocalizationConfig | null;
  onNavigate: (path: string) => void;
}

const SIDEBAR_DEFAULT_TYPES = new Set(['date', 'boolean', 'select', 'relation', 'media']);

function isoToDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DocumentEditorView({
  api,
  collection,
  collections,
  docId,
  currentUser,
  permissions,
  canManageRedirects = false,
  supportsPresign,
  customFields,
  localization,
  onNavigate,
}: DocumentEditorViewProps) {
  const { message, modal } = App.useApp();
  const isNew = !docId;
  const canCreate = permissions?.create ?? true;
  const canEdit = isNew
    ? canCreate
    : (permissions?.update ?? true);
  const canDelete = !isNew && (permissions?.delete ?? true);

  const hasLocalizedFields = Boolean(
    localization && collection.fields.some((f) => f.localized),
  );
  const defaultLocale = localization?.defaultLocale ?? 'en';
  const localeSet = new Set(localization?.locales.map((l) => l.code) ?? []);
  const [activeLocale, setActiveLocale] = useState<string>(defaultLocale);
  const [scheduledPublishAt, setScheduledPublishAt] = useState<string | null>(
    null,
  );
  const [initialSlug, setInitialSlug] = useState<string | null>(null);
  const [seoPreviewMode, setSeoPreviewMode] = useState<'google' | 'social'>(
    'google',
  );
  const [splitPreview, setSplitPreview] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<
    'desktop' | 'tablet' | 'mobile'
  >('desktop');
  const [previewNonce, setPreviewNonce] = useState(0);
  const primarySlugField = collection.fields.find((f) => f.type === 'slug');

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

  const handleCopyFromDefaultLocale = () => {
    if (!hasLocalizedFields || activeLocale === defaultLocale) return;
    let copiedCount = 0;
    const nextValues = { ...values };
    for (const f of collection.fields) {
      if (!f.localized) continue;
      const raw = values[f.name];
      let sourceVal: unknown;
      let baseMap: Record<string, unknown> = {};
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const keys = Object.keys(raw);
        if (keys.length > 0 && keys.every((k) => localeSet.has(k))) {
          baseMap = { ...(raw as Record<string, unknown>) };
          sourceVal = baseMap[defaultLocale];
        } else {
          sourceVal = raw;
          baseMap[defaultLocale] = raw;
        }
      } else {
        sourceVal = raw;
        if (raw !== undefined) baseMap[defaultLocale] = raw;
      }
      if (sourceVal === undefined || sourceVal === null) continue;
      try {
        baseMap[activeLocale] = JSON.parse(JSON.stringify(sourceVal));
      } catch {
        baseMap[activeLocale] = sourceVal;
      }
      nextValues[f.name] = baseMap;
      copiedCount += 1;
    }
    if (copiedCount === 0) {
      message.info(`No ${defaultLocale.toUpperCase()} content found to copy`);
      return;
    }
    setValues(nextValues);
    setDirty(true);
    message.success(
      `Copied ${copiedCount} field(s) from ${defaultLocale.toUpperCase()} to ${activeLocale.toUpperCase()}`,
    );
  };

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [revisions, setRevisions] = useState<BaseDocument[]>([]);
  const [expandedRevId, setExpandedRevId] = useState<string | null>(null);
  const [restoringRevId, setRestoringRevId] = useState<string | null>(null);
  const [comments, setComments] = useState<BaseDocument[]>([]);
  const [commentFilter, setCommentFilter] = useState<'open' | 'all'>('open');
  const [newComment, setNewComment] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [meta, setMeta] = useState<{
    status?: string;
    createdAt?: string;
    updatedAt?: string;
  }>({});

  useEffect(() => {
    if (isNew) {
      const defaults: Record<string, unknown> = {};
      for (const f of collection.fields) {
        if (f.defaultValue !== undefined) {
          defaults[f.name] = f.defaultValue;
        }
      }
      setValues(defaults);
      setMeta({ status: collection.drafts ? 'draft' : undefined });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    api
      .getDoc<BaseDocument>(
        collection.slug,
        docId,
        hasLocalizedFields ? { locale: 'all' } : undefined,
      )
      .then((doc) => {
        if (cancelled) return;
        const nextValues: Record<string, unknown> = {};
        for (const f of collection.fields) {
          nextValues[f.name] = doc[f.name];
        }
        setValues(nextValues);
        setScheduledPublishAt(
          typeof doc.scheduledPublishAt === 'string'
            ? doc.scheduledPublishAt
            : null,
        );
        setMeta({
          status: doc.status,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        });
        if (primarySlugField && typeof doc[primarySlugField.name] === 'string') {
          setInitialSlug(String(doc[primarySlugField.name]).trim() || null);
        }
        setSlugTouched(true);
      })
      .catch((err) => {
        if (cancelled) return;
        message.error(
          err instanceof Error ? err.message : 'Failed to load document',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, collection.drafts, collection.fields, collection.slug, docId, isNew, message]);

  const loadComments = useCallback(async () => {
    if (isNew || !docId) return;
    try {
      const res = await api.listComments(collection.slug, docId);
      setComments(res.docs);
    } catch {
      // Notes are non-critical
    }
  }, [api, collection.slug, docId, isNew]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const handleAddComment = async () => {
    if (!docId || !newComment.trim()) return;
    setCommentBusy(true);
    try {
      await api.addComment(collection.slug, docId, newComment.trim());
      setNewComment('');
      message.success('Note added');
      await loadComments();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Failed to add note');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleToggleComment = async (comment: BaseDocument) => {
    if (!docId) return;
    try {
      await api.toggleCommentResolved(
        collection.slug,
        docId,
        comment.id,
        !comment.resolved,
      );
      await loadComments();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to update note',
      );
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!docId) return;
    try {
      await api.deleteComment(collection.slug, docId, commentId);
      await loadComments();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete note',
      );
    }
  };

  const handleFieldChange = useCallback(
    (field: FieldDefinition, nextValue: unknown) => {
      if (field.type === 'slug') {
        setSlugTouched(true);
      }
      setDirty(true);
      setErrors((prev) => {
        if (!prev[field.name]) return prev;
        const copy = { ...prev };
        delete copy[field.name];
        return copy;
      });
      setValues((prev) => {
        const updated = { ...prev };
        if (hasLocalizedFields && field.localized) {
          const cur = prev[field.name];
          const baseMap =
            cur &&
            typeof cur === 'object' &&
            !Array.isArray(cur) &&
            Object.keys(cur).every((k) => localeSet.has(k))
              ? { ...(cur as Record<string, unknown>) }
              : cur !== undefined && cur !== null
                ? { [defaultLocale]: cur }
                : {};
          baseMap[activeLocale] = nextValue;
          updated[field.name] = baseMap;
        } else {
          updated[field.name] = nextValue;
        }
        // Auto-sync slug fields while creating until user edits slug manually
        if (
          isNew &&
          !slugTouched &&
          typeof nextValue === 'string' &&
          (!field.localized || activeLocale === defaultLocale)
        ) {
          for (const candidate of collection.fields) {
            if (candidate.type === 'slug' && candidate.from === field.name) {
              updated[candidate.name] = slugify(nextValue);
            }
          }
        }
        return updated;
      });
    },
    [activeLocale, collection.fields, defaultLocale, hasLocalizedFields, isNew, localeSet, slugTouched],
  );

  const handleSave = useCallback(
    async (statusOverride?: 'draft' | 'published') => {
      setSaving(true);
      setErrors({});
      try {
        const payload: Record<string, unknown> = { ...values };
        if (collection.drafts) {
          if (statusOverride) {
            payload.status = statusOverride;
          }
          payload.scheduledPublishAt =
            statusOverride === 'published' ? null : scheduledPublishAt;
        }
        const saveOpts = hasLocalizedFields ? { locale: 'all' } : undefined;
        const saved = isNew
          ? await api.createDoc(collection.slug, payload, saveOpts)
          : await api.updateDoc(collection.slug, docId, payload, saveOpts);

        setDirty(false);
        setPreviewNonce((n) => n + 1);
        if (statusOverride === 'published') {
          setScheduledPublishAt(null);
        }
        setMeta({
          status: saved.status,
          createdAt: saved.createdAt,
          updatedAt: saved.updatedAt,
        });

        const prevSlug = initialSlug;
        const nextSlugRaw = primarySlugField
          ? (saved[primarySlugField.name] ?? values[primarySlugField.name])
          : null;
        const nextSlug =
          typeof nextSlugRaw === 'string' && nextSlugRaw.trim()
            ? nextSlugRaw.trim()
            : null;
        const buildDocPath = (slugVal: string): string => {
          const template = collection.admin?.previewPath;
          if (template) {
            return template.replace(/:([a-zA-Z0-9_]+)/g, (_, key: string) => {
              if (key === 'id') return encodeURIComponent(saved.id);
              if (key === primarySlugField?.name || key === 'slug') {
                return encodeURIComponent(slugVal);
              }
              const fieldVal = saved[key];
              return fieldVal !== undefined && fieldVal !== null
                ? encodeURIComponent(String(fieldVal))
                : '';
            });
          }
          return `/${collection.slug}/${encodeURIComponent(slugVal)}`;
        };

        const isNowPublished =
          !collection.drafts || saved.status === 'published';
        if (
          !isNew &&
          canManageRedirects &&
          isNowPublished &&
          primarySlugField &&
          prevSlug &&
          nextSlug &&
          prevSlug !== nextSlug
        ) {
          const oldPath = buildDocPath(prevSlug);
          const newPath = buildDocPath(nextSlug);
          modal.confirm({
            title: 'Create 301 redirect for changed slug?',
            content: `Redirect "${oldPath}" → "${newPath}" so existing links and SEO rankings are preserved?`,
            okText: 'Create 301 Redirect',
            cancelText: 'Skip',
            onOk: async () => {
              try {
                await api.createRedirect({
                  fromPath: oldPath,
                  toUrl: newPath,
                  statusCode: '301',
                  active: true,
                  note: `Auto-created when ${collection.slug} slug changed`,
                });
                message.success(`301 redirect created: ${oldPath} → ${newPath}`);
              } catch (redirectErr) {
                message.error(
                  redirectErr instanceof Error
                    ? redirectErr.message
                    : 'Failed to create redirect',
                );
              }
            },
          });
        }
        setInitialSlug(nextSlug);

        const publishedLivePath =
          statusOverride === 'published' &&
          collection.admin?.previewPath &&
          nextSlug
            ? buildDocPath(nextSlug)
            : null;
        message.success(
          statusOverride === 'published'
            ? publishedLivePath && !publishedLivePath.endsWith('/')
              ? `Published successfully — live at ${publishedLivePath}`
              : 'Published successfully'
            : isNew
              ? 'Created successfully'
              : 'Saved changes',
        );
        if (isNew) {
          onNavigate(`/collections/${collection.slug}/${saved.id}`);
        }
      } catch (err) {
        if (err instanceof ApiRequestError && err.issues.length > 0) {
          const map: Record<string, string> = {};
          for (const issue of err.issues) {
            if (issue.path) map[issue.path] = issue.message;
          }
          setErrors(map);
          message.error('Please fix the highlighted validation errors.');
        } else {
          message.error(
            err instanceof Error ? err.message : 'Failed to save document',
          );
        }
      } finally {
        setSaving(false);
      }
    },
    [api, canManageRedirects, collection.admin?.previewPath, collection.drafts, collection.slug, docId, hasLocalizedFields, initialSlug, isNew, message, modal, onNavigate, primarySlugField, scheduledPublishAt, values],
  );

  // Cmd/Ctrl+S shortcut & browser tab close guard for unsaved changes
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        canEdit &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        void handleSave();
      }
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [canEdit, dirty, handleSave]);

  const handleBack = () => {
    const target = `/collections/${collection.slug}`;
    if (!dirty) {
      onNavigate(target);
      return;
    }
    modal.confirm({
      title: 'Discard unsaved changes?',
      content: 'You have unsaved edits that will be lost if you leave this page.',
      okText: 'Discard & Leave',
      okButtonProps: { danger: true },
      cancelText: 'Keep Editing',
      onOk: () => onNavigate(target),
    });
  };

  const handleDelete = async () => {
    if (!docId) return;
    try {
      await api.deleteDoc(collection.slug, docId);
      message.success(
        collection.softDelete ? 'Moved to Trash' : 'Document deleted',
      );
      onNavigate(`/collections/${collection.slug}`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleDuplicate = async () => {
    if (!docId) return;
    setDuplicating(true);
    try {
      const cloned = await api.duplicateDoc(collection.slug, docId);
      message.success('Duplicated as draft');
      onNavigate(`/collections/${collection.slug}/${cloned.id}`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to duplicate document',
      );
    } finally {
      setDuplicating(false);
    }
  };

  const openHistory = async () => {
    if (!docId) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await api.listRevisions(collection.slug, docId, { limit: 50 });
      setRevisions(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load version history',
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleRestoreRevision = async (rev: BaseDocument) => {
    if (!docId) return;
    setRestoringRevId(rev.id);
    try {
      const restored = await api.restoreRevision(
        collection.slug,
        docId,
        rev.id,
      );
      const nextValues: Record<string, unknown> = {};
      for (const f of collection.fields) {
        nextValues[f.name] = restored[f.name];
      }
      setValues(nextValues);
      setMeta({
        status: restored.status,
        createdAt: restored.createdAt,
        updatedAt: restored.updatedAt,
      });
      setDirty(false);
      setHistoryOpen(false);
      message.success(`Restored version v${String(rev.version ?? '')}`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to restore revision',
      );
    } finally {
      setRestoringRevId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  const visibleFields = collection.fields.filter((f) => !f.hidden);
  const mainFields = visibleFields.filter((f) => {
    if (f.admin?.position === 'main') return true;
    if (f.admin?.position === 'sidebar') return false;
    return !SIDEBAR_DEFAULT_TYPES.has(f.type);
  });
  const sidebarFields = visibleFields.filter((f) => !mainFields.includes(f));

  const titleField = collection.admin?.useAsTitle;
  const rawTitleVal = titleField ? values[titleField] : (values.title ?? values.name);
  const resolvedTitleVal =
    hasLocalizedFields &&
    rawTitleVal &&
    typeof rawTitleVal === 'object' &&
    !Array.isArray(rawTitleVal)
      ? ((rawTitleVal as Record<string, unknown>)[activeLocale] ??
        (rawTitleVal as Record<string, unknown>)[defaultLocale])
      : rawTitleVal;
  const heading = isNew
    ? `New ${collection.label ?? collection.slug}`
    : String(resolvedTitleVal ?? docId);

  const previewTemplate = collection.admin?.previewPath;
  const resolvedPreviewPath =
    !isNew && previewTemplate
      ? previewTemplate.replace(/:([a-zA-Z0-9_]+)/g, (_, key: string) => {
          if (key === 'id') return encodeURIComponent(docId ?? '');
          const fieldVal = values[key];
          return fieldVal !== undefined && fieldVal !== null
            ? encodeURIComponent(String(fieldVal))
            : '';
        })
      : null;

  const isValidPreviewPath = Boolean(
    resolvedPreviewPath && !resolvedPreviewPath.endsWith('/'),
  );
  const localizedPreviewPath =
    resolvedPreviewPath && hasLocalizedFields
      ? `${resolvedPreviewPath}${resolvedPreviewPath.includes('?') ? '&' : '?'}lang=${encodeURIComponent(activeLocale)}`
      : resolvedPreviewPath;
  const isPublished = !collection.drafts || meta.status === 'published';
  const previewUrl =
    isValidPreviewPath && localizedPreviewPath
      ? isPublished
        ? localizedPreviewPath
        : `${api.basePath}/draft/enable?redirect=${encodeURIComponent(localizedPreviewPath)}`
      : null;

  return (
    <div className="space-y-5">
      {/* Sticky Editor Top Bar */}
      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-canvas/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button icon={<ArrowLeftOutlined />} onClick={handleBack}>
            Back
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Typography.Title level={4} className="!mb-0 truncate !tracking-tight">
                {heading}
              </Typography.Title>
              {collection.drafts && (
                meta.status === 'published' ? (
                  <Tag color="success">Published</Tag>
                ) : scheduledPublishAt ? (
                  <Tag color="processing">Scheduled</Tag>
                ) : (
                  <Tag color="default">Draft</Tag>
                )
              )}
              {dirty && <Tag color="warning">Unsaved</Tag>}
              {!canEdit && <Tag>Read-only</Tag>}
            </div>
          </div>
        </div>

        <Space wrap>
          {hasLocalizedFields && localization && (
            <Space size={6} className="mr-1">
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
              {canEdit && activeLocale !== defaultLocale && (
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={handleCopyFromDefaultLocale}
                >
                  Copy from {defaultLocale.toUpperCase()}
                </Button>
              )}
            </Space>
          )}
          {!isNew && collection.versions && (
            <Button
              icon={<HistoryOutlined />}
              onClick={() => void openHistory()}
            >
              History
            </Button>
          )}
          {!isNew && canCreate && (
            <Button
              icon={<CopyOutlined />}
              loading={duplicating}
              onClick={() => void handleDuplicate()}
            >
              Duplicate
            </Button>
          )}
          {previewUrl && (
            <>
              <Button
                type={splitPreview ? 'primary' : 'default'}
                icon={<SplitCellsOutlined />}
                onClick={() => setSplitPreview((prev) => !prev)}
              >
                {splitPreview ? 'Hide Preview' : 'Split Preview'}
              </Button>
              <Button
                icon={<EyeOutlined />}
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {isPublished ? 'View' : 'Preview Draft'}
              </Button>
            </>
          )}
          {canDelete && (
            <Popconfirm
              title={
                collection.softDelete
                  ? 'Move this document to Trash?'
                  : 'Delete this document?'
              }
              okText={collection.softDelete ? 'Move to Trash' : 'Delete'}
              okButtonProps={{ danger: true }}
              onConfirm={() => void handleDelete()}
            >
              <Button danger icon={<DeleteOutlined />}>
                Delete
              </Button>
            </Popconfirm>
          )}
          {canEdit &&
            (collection.drafts ? (
              <>
                <Button
                  icon={<SaveOutlined />}
                  loading={saving}
                  onClick={() => void handleSave('draft')}
                >
                  Save Draft
                </Button>
                <Button
                  type="primary"
                  icon={<CheckOutlined />}
                  loading={saving}
                  onClick={() => void handleSave('published')}
                >
                  Publish
                </Button>
              </>
            ) : (
              <Button
                type="primary"
                icon={<SaveOutlined />}
                loading={saving}
                onClick={() => void handleSave()}
              >
                Save
              </Button>
            ))}
        </Space>
      </div>

      {/* 2-Column Editorial Layout (or Split-Screen Live Preview) */}
      <div
        className={
          splitPreview && previewUrl
            ? 'grid grid-cols-1 gap-5 xl:grid-cols-12'
            : 'grid grid-cols-1 gap-6 lg:grid-cols-12'
        }
      >
        <div
          className={
            splitPreview && previewUrl
              ? 'space-y-5 xl:col-span-6'
              : 'space-y-5 lg:col-span-8'
          }
        >
          <Card className="border-border">
            <div className="space-y-5">
              {mainFields.length === 0 ? (
                <Typography.Text type="secondary">
                  All fields for this collection are configured in the sidebar.
                </Typography.Text>
              ) : (
                mainFields.map((f) => (
                  <FieldRenderer
                    key={hasLocalizedFields && f.localized ? `${f.name}:${activeLocale}` : f.name}
                    field={f}
                    value={readFieldValue(f)}
                    formValues={values}
                    error={errors[f.name]}
                    readOnly={!canEdit}
                    api={api}
                    supportsPresign={supportsPresign}
                    customFields={customFields}
                    collections={collections}
                    localization={localization}
                    localeBadge={hasLocalizedFields && f.localized ? activeLocale : undefined}
                    onChange={(val) => handleFieldChange(f, val)}
                  />
                ))
              )}
            </div>
          </Card>
        </div>

        <div
          className={
            splitPreview && previewUrl
              ? 'space-y-5 xl:col-span-6'
              : 'space-y-5 lg:col-span-4'
          }
        >
          {splitPreview && previewUrl && (
            <Card
              size="small"
              className="border-border xl:sticky xl:top-20"
              title={
                <Space size={6}>
                  <SplitCellsOutlined className="text-primary" />
                  <span>Live Preview</span>
                </Space>
              }
              extra={
                <Space size={6} wrap>
                  <Segmented
                    size="small"
                    value={previewViewport}
                    onChange={(val) =>
                      setPreviewViewport(val as 'desktop' | 'tablet' | 'mobile')
                    }
                    options={[
                      {
                        value: 'desktop',
                        icon: <DesktopOutlined />,
                        title: 'Desktop',
                      },
                      {
                        value: 'tablet',
                        icon: <TabletOutlined />,
                        title: 'Tablet (768px)',
                      },
                      {
                        value: 'mobile',
                        icon: <MobileOutlined />,
                        title: 'Mobile (390px)',
                      },
                    ]}
                  />
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    title="Reload preview"
                    onClick={() => setPreviewNonce((n) => n + 1)}
                  />
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    title="Open in new tab"
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                </Space>
              }
            >
              <div className="flex justify-center overflow-auto rounded-lg bg-canvas p-2">
                <iframe
                  key={`${previewUrl}:${previewNonce}`}
                  src={previewUrl}
                  title="Live page preview"
                  className={`h-[75vh] rounded-md border border-border bg-white shadow-sm transition-all ${
                    previewViewport === 'mobile'
                      ? 'w-[390px]'
                      : previewViewport === 'tablet'
                        ? 'w-[768px]'
                        : 'w-full'
                  }`}
                />
              </div>
            </Card>
          )}
          {collection.drafts && (
            <Card title="Publishing" size="small" className="border-border">
              <div className="space-y-2">
                <label className="block text-xs font-medium opacity-75">
                  Schedule Publish (optional)
                </label>
                <Input
                  type="datetime-local"
                  disabled={!canEdit}
                  value={isoToDatetimeLocal(scheduledPublishAt)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDirty(true);
                    if (!raw) {
                      setScheduledPublishAt(null);
                      return;
                    }
                    const d = new Date(raw);
                    if (!Number.isNaN(d.getTime())) {
                      setScheduledPublishAt(d.toISOString());
                    }
                  }}
                />
                {scheduledPublishAt && (
                  <div className="flex items-center justify-between text-[11px] opacity-70">
                    <span>
                      Due: {new Date(scheduledPublishAt).toLocaleString()}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setDirty(true);
                          setScheduledPublishAt(null);
                        }}
                        className="text-red-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}

          {sidebarFields.length > 0 && (
            <Card title="Properties" size="small" className="border-border">
              <div className="space-y-4">
                {sidebarFields.map((f) => (
                  <FieldRenderer
                    key={hasLocalizedFields && f.localized ? `${f.name}:${activeLocale}` : f.name}
                    field={f}
                    value={readFieldValue(f)}
                    formValues={values}
                    error={errors[f.name]}
                    readOnly={!canEdit}
                    api={api}
                    supportsPresign={supportsPresign}
                    customFields={customFields}
                    collections={collections}
                    localization={localization}
                    localeBadge={hasLocalizedFields && f.localized ? activeLocale : undefined}
                    onChange={(val) => handleFieldChange(f, val)}
                  />
                ))}
              </div>
            </Card>
          )}

          {!isNew && (
            <Card title="Document Info" size="small" className="border-border">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">ID</span>
                  <span className="truncate font-mono">{docId}</span>
                </div>
                {meta.createdAt && (
                  <div className="flex justify-between gap-2">
                    <span className="opacity-60">Created</span>
                    <span>{new Date(meta.createdAt).toLocaleString()}</span>
                  </div>
                )}
                {meta.updatedAt && (
                  <div className="flex justify-between gap-2">
                    <span className="opacity-60">Updated</span>
                    <span>{new Date(meta.updatedAt).toLocaleString()}</span>
                  </div>
                )}
              </div>
            </Card>
          )}

          {!isNew && (() => {
            const openCount = comments.filter((c) => !c.resolved).length;
            const visibleComments =
              commentFilter === 'open'
                ? comments.filter((c) => !c.resolved)
                : comments;
            return (
              <Card
                size="small"
                className="border-border"
                title={
                  <Space size={6}>
                    <CommentOutlined className="text-primary" />
                    <span>Editorial Notes</span>
                    {openCount > 0 && (
                      <Tag color="blue" className="m-0 text-[10px]">
                        {openCount} open
                      </Tag>
                    )}
                  </Space>
                }
                extra={
                  <Segmented
                    size="small"
                    value={commentFilter}
                    onChange={(v) => setCommentFilter(v as 'open' | 'all')}
                    options={[
                      { label: 'Open', value: 'open' },
                      { label: 'All', value: 'all' },
                    ]}
                  />
                }
              >
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Input.TextArea
                      rows={2}
                      size="small"
                      placeholder="Leave an internal review note..."
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                    />
                    <Button
                      size="small"
                      type="primary"
                      loading={commentBusy}
                      disabled={!newComment.trim()}
                      onClick={() => void handleAddComment()}
                    >
                      Add Note
                    </Button>
                  </div>

                  {visibleComments.length === 0 ? (
                    <div className="rounded border border-dashed border-border py-4 text-center text-[11px] opacity-55">
                      No {commentFilter === 'open' ? 'open ' : ''}notes yet.
                    </div>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                      {visibleComments.map((c) => {
                        const isResolved = Boolean(c.resolved);
                        const canRemove =
                          currentUser?.role === 'admin' ||
                          (currentUser && c.authorId === currentUser.id);
                        return (
                          <div
                            key={c.id}
                            className={`rounded-lg border border-border p-2.5 text-xs ${
                              isResolved ? 'bg-canvas/40 opacity-70' : 'bg-surface'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="truncate font-semibold">
                                {String(c.authorName ?? c.authorEmail ?? 'Team')}
                              </span>
                              <Space size={2}>
                                <Button
                                  size="small"
                                  type="text"
                                  icon={
                                    isResolved ? (
                                      <UndoOutlined />
                                    ) : (
                                      <CheckOutlined />
                                    )
                                  }
                                  title={
                                    isResolved ? 'Reopen note' : 'Mark resolved'
                                  }
                                  onClick={() => void handleToggleComment(c)}
                                />
                                {canRemove && (
                                  <Button
                                    size="small"
                                    type="text"
                                    danger
                                    icon={<DeleteOutlined />}
                                    onClick={() =>
                                      void handleDeleteComment(c.id)
                                    }
                                  />
                                )}
                              </Space>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap break-words text-[12px]">
                              {String(c.body ?? '')}
                            </p>
                            <div className="mt-1 text-[10px] opacity-50">
                              {c.createdAt
                                ? new Date(c.createdAt).toLocaleString()
                                : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </Card>
            );
          })()}

          {(titleField || primarySlugField) && (() => {
            const pickLocalized = (raw: unknown): string => {
              if (typeof raw === 'string') return raw;
              if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                const obj = raw as Record<string, unknown>;
                const candidate = obj[activeLocale] ?? obj[defaultLocale];
                if (typeof candidate === 'string') return candidate;
              }
              return '';
            };
            const seoTitle = (
              pickLocalized(resolvedTitleVal) ||
              collection.label ||
              collection.slug
            ).trim();
            const seoDesc = (
              pickLocalized(values.excerpt) ||
              pickLocalized(values.description) ||
              pickLocalized(values.summary)
            ).trim();
            const slugStr = primarySlugField
              ? pickLocalized(values[primarySlugField.name]).trim()
              : '';
            const origin =
              typeof window !== 'undefined'
                ? window.location.host
                : 'example.com';
            const displayPath =
              collection.admin?.previewPath && slugStr
                ? collection.admin.previewPath.replace(':slug', slugStr).replace(':id', docId ?? 'id')
                : slugStr
                  ? `/${collection.slug}/${slugStr}`
                  : `/${collection.slug}`;
            const titleColor =
              seoTitle.length >= 30 && seoTitle.length <= 60
                ? 'green'
                : seoTitle.length === 0
                  ? 'red'
                  : 'orange';
            const descColor =
              seoDesc.length >= 70 && seoDesc.length <= 160
                ? 'green'
                : seoDesc.length === 0
                  ? 'default'
                  : 'orange';
            return (
              <Card
                title="SEO & Social Preview"
                size="small"
                className="border-border"
                extra={
                  <Segmented
                    size="small"
                    value={seoPreviewMode}
                    onChange={(val) =>
                      setSeoPreviewMode(val as 'google' | 'social')
                    }
                    options={[
                      { label: 'Google', value: 'google' },
                      { label: 'Social OG', value: 'social' },
                    ]}
                  />
                }
              >
                <div className="space-y-3">
                  {seoPreviewMode === 'google' ? (
                    <div className="rounded-lg border border-border bg-canvas/50 p-3">
                      <div className="truncate text-[11px] text-foreground/65">
                        {origin}
                        {displayPath.replace(/\//g, ' › ')}
                      </div>
                      <div className="mt-0.5 line-clamp-1 text-sm font-medium text-[#1a0dab] dark:text-[#8ab4f8]">
                        {seoTitle || 'Untitled page'}
                      </div>
                      <div className="mt-1 line-clamp-2 text-xs text-foreground/70">
                        {seoDesc ||
                          'Add an excerpt or description to optimize your search snippet.'}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-lg border border-border bg-canvas/50">
                      <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-primary/15 to-primary/5 text-xs font-medium text-foreground/50">
                        OpenGraph Image (1200×630)
                      </div>
                      <div className="space-y-0.5 p-3">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-foreground/50">
                          {origin}
                        </div>
                        <div className="line-clamp-1 text-sm font-semibold">
                          {seoTitle || 'Untitled page'}
                        </div>
                        <div className="line-clamp-2 text-xs text-foreground/70">
                          {seoDesc || 'Preview description for shared links.'}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    <Tag color={titleColor} className="m-0 text-[10px]">
                      Title: {seoTitle.length}/60
                    </Tag>
                    <Tag color={descColor} className="m-0 text-[10px]">
                      Desc: {seoDesc.length}/160
                    </Tag>
                    <Tag
                      color={slugStr ? 'green' : 'default'}
                      className="m-0 text-[10px]"
                    >
                      {slugStr ? 'Slug OK' : 'No Slug'}
                    </Tag>
                  </div>
                </div>
              </Card>
            );
          })()}
        </div>
      </div>

      <Drawer
        open={historyOpen}
        title="Version History"
        size="default"
        onClose={() => setHistoryOpen(false)}
      >
        {historyLoading ? (
          <div className="flex h-40 items-center justify-center">
            <Spin />
          </div>
        ) : revisions.length === 0 ? (
          <Empty description="No revisions recorded yet" />
        ) : (
          <div className="space-y-3">
            {revisions.map((rev) => {
              const reason = String(rev.reason ?? 'update');
              const reasonColor =
                reason === 'publish'
                  ? 'cyan'
                  : reason === 'restore'
                    ? 'gold'
                    : reason === 'create'
                      ? 'green'
                      : 'blue';
              const snapshot =
                rev.snapshot && typeof rev.snapshot === 'object'
                  ? (rev.snapshot as Record<string, unknown>)
                  : {};
              const isExpanded = expandedRevId === rev.id;
              const diffFields = collection.fields
                .filter((f) => !f.hidden)
                .filter(
                  (f) =>
                    JSON.stringify(snapshot[f.name] ?? null) !==
                    JSON.stringify(values[f.name] ?? null),
                );
              return (
                <Card key={rev.id} size="small" className="border-border">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <Space size={4} wrap>
                        <Tag className="font-mono">
                          v{String(rev.version ?? '')}
                        </Tag>
                        <Tag color={reasonColor} className="capitalize">
                          {reason}
                        </Tag>
                        {typeof rev.status === 'string' && (
                          <Tag
                            color={
                              rev.status === 'published' ? 'success' : 'default'
                            }
                          >
                            {rev.status}
                          </Tag>
                        )}
                      </Space>
                      <div className="text-xs opacity-70">
                        {typeof rev.actorEmail === 'string'
                          ? rev.actorEmail
                          : 'system'}
                        {' · '}
                        {new Date(rev.createdAt).toLocaleString()}
                      </div>
                    </div>

                    {canEdit && (
                      <Popconfirm
                        title={`Restore version v${String(rev.version ?? '')}?`}
                        description="A new restore revision will be recorded."
                        okText="Restore"
                        onConfirm={() => void handleRestoreRevision(rev)}
                      >
                        <Button
                          size="small"
                          icon={<UndoOutlined />}
                          loading={restoringRevId === rev.id}
                        >
                          Restore
                        </Button>
                      </Popconfirm>
                    )}
                  </div>

                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRevId(isExpanded ? null : rev.id)
                      }
                      className="text-xs text-primary hover:underline"
                    >
                      {isExpanded
                        ? 'Hide snapshot'
                        : diffFields.length > 0
                          ? `Inspect (${diffFields.length} changed vs current)`
                          : 'Matches current values'}
                    </button>
                    {isExpanded && (
                      <div className="mt-2 space-y-1.5 rounded border border-border bg-canvas/50 p-2 text-xs">
                        {diffFields.length === 0 ? (
                          <span className="opacity-60">
                            No differences from current form values.
                          </span>
                        ) : (
                          diffFields.map((f) => (
                            <div key={f.name} className="space-y-0.5">
                              <div className="font-medium">
                                {f.label ?? f.name}
                              </div>
                              <div className="break-all font-mono text-[11px] opacity-75">
                                {typeof snapshot[f.name] === 'object'
                                  ? JSON.stringify(snapshot[f.name])
                                  : String(snapshot[f.name] ?? '—')}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Drawer>
    </div>
  );
}
