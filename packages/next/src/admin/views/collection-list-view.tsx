'use client';

import {
  AppstoreOutlined,
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  HomeOutlined,
  PlusOutlined,
  ProjectOutlined,
  RollbackOutlined,
  SearchOutlined,
  SettingOutlined,
  StarOutlined,
  TableOutlined,
  UndoOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type {
  BaseDocument,
  CollectionPermissions,
  DocumentStatus,
  ImportDocumentsResult,
  SchemaCollectionSummary,
} from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Dropdown,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Popover,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  localizeCollectionLabel,
  localizeFieldColumnLabel,
  useAdminUiPrefs,
} from '../lib/admin-ui-prefs.js';
import type { RVCMSApiClient } from '../lib/api-client.js';

interface SavedCollectionView {
  id: string;
  name: string;
  search: string;
  statusFilter: DocumentStatus | 'all';
  sort: string;
  columns: string[];
}

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export interface CollectionListViewProps {
  api: RVCMSApiClient;
  collection: SchemaCollectionSummary;
  permissions?: CollectionPermissions;
  onNavigate: (path: string) => void;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return `${value.length} item(s)`;
  if (typeof value === 'object') return '[Object]';
  return String(value);
}

export function CollectionListView({
  api,
  collection,
  permissions,
  onNavigate,
}: CollectionListViewProps) {
  const canCreate = permissions?.create ?? true;
  const canUpdate = permissions?.update ?? true;
  const canDelete = permissions?.delete ?? true;
  const { message } = App.useApp();
  const { locale, t } = useAdminUiPrefs();
  const [docs, setDocs] = useState<BaseDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'all'>('all');
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active');
  const getDefaultSort = () =>
    typeof collection.admin?.defaultSort === 'string'
      ? collection.admin.defaultSort
      : '-createdAt';

  const [sort, setSort] = useState<string>(getDefaultSort);
  const [loading, setLoading] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'create' | 'upsert'>('create');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRawText, setImportRawText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] =
    useState<ImportDocumentsResult | null>(null);
  const [homePageSlug, setHomePageSlug] = useState<string>('home');

  useEffect(() => {
    if (collection.slug !== 'pages') return;
    let cancelled = false;
    void api
      .getGlobal('site_settings')
      .then((g) => {
        if (cancelled) return;
        const raw =
          typeof g.homePageSlug === 'string' && g.homePageSlug.trim()
            ? g.homePageSlug.trim().toLowerCase()
            : 'home';
        setHomePageSlug(raw);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [api, collection.slug]);

  const isHomepageDoc = (record: BaseDocument): boolean =>
    collection.slug === 'pages' &&
    String(record.slug ?? '').trim().toLowerCase() === homePageSlug;

  const handleSetAsHomepage = async (record: BaseDocument) => {
    const slugVal = String(record.slug ?? '').trim().toLowerCase();
    if (!slugVal) {
      message.warning('This page needs a slug before setting it as Homepage.');
      return;
    }
    try {
      await api.updateGlobal('site_settings', { homePageSlug: slugVal });
      setHomePageSlug(slugVal);
      message.success(`Homepage set to "${slugVal}" (live at "/")`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to update homepage setting',
      );
    }
  };

  const defaultColumnNames = useMemo(
    () =>
      collection.admin?.listColumns && collection.admin.listColumns.length > 0
        ? collection.admin.listColumns
        : collection.fields
            .filter(
              (f) => !f.hidden && f.type !== 'richtext' && f.type !== 'blocks',
            )
            .slice(0, 4)
            .map((f) => f.name),
    [collection.admin?.listColumns, collection.fields],
  );

  const allToggleableColumns = useMemo(() => {
    const items = collection.fields
      .filter((f) => !f.hidden && f.type !== 'blocks')
      .map((f) => ({ name: f.name, label: f.label ?? f.name }));
    if (collection.timestamps) {
      if (!items.some((i) => i.name === 'createdAt')) {
        items.push({ name: 'createdAt', label: 'Created At' });
      }
      if (!items.some((i) => i.name === 'updatedAt')) {
        items.push({ name: 'updatedAt', label: 'Updated At' });
      }
    }
    return items;
  }, [collection.fields, collection.timestamps]);

  const colsStorageKey = `rvcms:cols:${collection.slug}`;
  const viewsStorageKey = `rvcms:views:${collection.slug}`;
  const layoutStorageKey = `rvcms:layout:${collection.slug}`;

  const groupableFields = useMemo(() => {
    const out: Array<{
      name: string;
      label: string;
      options: Array<{ label: string; value: string }>;
    }> = [];
    for (const f of collection.fields) {
      if (f.type === 'select' && !f.multiple && f.options.length > 0) {
        out.push({
          name: f.name,
          label: f.label ?? f.name,
          options: f.options.map((o) => ({ label: o.label, value: o.value })),
        });
      }
    }
    if (collection.drafts) {
      out.push({
        name: 'status',
        label: 'Status',
        options: [
          { label: 'Draft', value: 'draft' },
          { label: 'Published', value: 'published' },
        ],
      });
    }
    return out;
  }, [collection.drafts, collection.fields]);

  const [layoutMode, setLayoutMode] = useState<'table' | 'grid' | 'kanban'>(
    () => {
      const saved = readStorageJson<string | null>(layoutStorageKey, null);
      if (saved === 'grid' || saved === 'table') return saved;
      if (saved === 'kanban' && groupableFields.length > 0) return 'kanban';
      return 'table';
    },
  );
  const [kanbanGroupField, setKanbanGroupField] = useState<string>(
    () => groupableFields[0]?.name ?? 'status',
  );
  const [draggingDocId, setDraggingDocId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const [visibleColumns, setVisibleColumns] = useState<string[]>(() => {
    const saved = readStorageJson<string[] | null>(colsStorageKey, null);
    return Array.isArray(saved) && saved.length > 0 ? saved : defaultColumnNames;
  });
  const [savedViews, setSavedViews] = useState<SavedCollectionView[]>(() =>
    readStorageJson<SavedCollectionView[]>(viewsStorageKey, []),
  );
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');

  useEffect(() => {
    setPage(1);
    setSearch('');
    setStatusFilter('all');
    setViewMode('active');
    setSelectedRowKeys([]);
    setSort(
      typeof collection.admin?.defaultSort === 'string'
        ? collection.admin.defaultSort
        : '-createdAt',
    );
    const savedCols = readStorageJson<string[] | null>(colsStorageKey, null);
    setVisibleColumns(
      Array.isArray(savedCols) && savedCols.length > 0
        ? savedCols
        : defaultColumnNames,
    );
    setSavedViews(readStorageJson<SavedCollectionView[]>(viewsStorageKey, []));
    const savedLayout = readStorageJson<string | null>(layoutStorageKey, null);
    if (savedLayout === 'grid' || savedLayout === 'table') {
      setLayoutMode(savedLayout);
    } else if (savedLayout === 'kanban' && groupableFields.length > 0) {
      setLayoutMode('kanban');
    } else {
      setLayoutMode('table');
    }
    setKanbanGroupField(groupableFields[0]?.name ?? 'status');
  }, [collection.admin?.defaultSort, collection.slug, colsStorageKey, defaultColumnNames, groupableFields, layoutStorageKey, viewsStorageKey]);

  const handleLayoutChange = (next: 'table' | 'grid' | 'kanban') => {
    setLayoutMode(next);
    writeStorageJson(layoutStorageKey, next);
  };

  const handleKanbanDrop = async (docId: string, targetValue: string) => {
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return;
    const prevValue = doc[kanbanGroupField];
    if (String(prevValue ?? '') === targetValue) return;
    // Optimistic update
    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, [kanbanGroupField]: targetValue } : d,
      ),
    );
    try {
      await api.updateDoc(collection.slug, docId, {
        [kanbanGroupField]: targetValue,
      });
      message.success(`Moved to ${targetValue}`);
    } catch (err) {
      // Roll back on failure
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, [kanbanGroupField]: prevValue } : d,
        ),
      );
      message.error(
        err instanceof Error ? err.message : 'Failed to move card',
      );
    }
  };

  const updateVisibleColumns = (next: string[]) => {
    if (next.length === 0) return;
    setVisibleColumns(next);
    writeStorageJson(colsStorageKey, next);
  };

  const handleSaveView = () => {
    const trimmed = newViewName.trim();
    if (!trimmed) {
      message.warning('Enter a name for this saved view');
      return;
    }
    const view: SavedCollectionView = {
      id: `sv_${Math.random().toString(36).slice(2, 9)}`,
      name: trimmed,
      search,
      statusFilter,
      sort,
      columns: visibleColumns,
    };
    const next = [...savedViews, view];
    setSavedViews(next);
    writeStorageJson(viewsStorageKey, next);
    setNewViewName('');
    setSaveViewOpen(false);
    message.success(`Saved view "${trimmed}"`);
  };

  const applySavedView = (view: SavedCollectionView) => {
    setPage(1);
    setSearch(view.search);
    setStatusFilter(view.statusFilter);
    setSort(view.sort);
    if (Array.isArray(view.columns) && view.columns.length > 0) {
      updateVisibleColumns(view.columns);
    }
    message.success(`Applied view "${view.name}"`);
  };

  const deleteSavedView = (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    writeStorageJson(viewsStorageKey, next);
  };

  const loadDocs = useCallback(async () => {
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const validFields = new Set([
      'id',
      ...(collection.drafts ? ['status'] : []),
      ...(collection.timestamps ? ['createdAt', 'updatedAt'] : []),
      ...(collection.softDelete ? ['deletedAt'] : []),
      ...collection.fields.map((f) => f.name),
    ]);
    const safeSort = validFields.has(sortField)
      ? sort
      : typeof collection.admin?.defaultSort === 'string'
        ? collection.admin.defaultSort
        : '-createdAt';

    const inTrash = Boolean(collection.softDelete && viewMode === 'trash');

  const resolvePreviewUrl = (record: BaseDocument): string | null => {
    if (isHomepageDoc(record)) {
      const isLive = !collection.drafts || record.status === 'published';
      return isLive ? '/' : `${api.basePath}/draft/enable?redirect=%2F`;
    }
    const template = collection.admin?.previewPath;
    if (!template) return null;
    const resolved = template.replace(/:([a-zA-Z0-9_]+)/g, (_, key: string) => {
      if (key === 'id') return encodeURIComponent(record.id);
      const val = record[key];
      return val !== undefined && val !== null
        ? encodeURIComponent(String(val))
        : '';
    });
    if (!resolved || resolved.endsWith('/')) return null;
    const isLive = !collection.drafts || record.status === 'published';
    return isLive
      ? resolved
      : `${api.basePath}/draft/enable?redirect=${encodeURIComponent(resolved)}`;
  };

    setLoading(true);
    try {
      const res = await api.listDocs(collection.slug, {
        page,
        limit,
        search: search || undefined,
        status: !inTrash && collection.drafts ? statusFilter : undefined,
        sort: safeSort,
        onlyDeleted: inTrash ? true : undefined,
      });
      setDocs(res.docs);
      setTotal(res.totalDocs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load documents',
      );
    } finally {
      setLoading(false);
    }
  }, [
    api,
    collection.admin?.defaultSort,
    collection.drafts,
    collection.fields,
    collection.slug,
    collection.softDelete,
    collection.timestamps,
    limit,
    message,
    page,
    search,
    sort,
    statusFilter,
    viewMode,
  ]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const inTrash = Boolean(collection.softDelete && viewMode === 'trash');

  const resolvePreviewUrl = (record: BaseDocument): string | null => {
    if (isHomepageDoc(record)) {
      const isLive = !collection.drafts || record.status === 'published';
      return isLive ? '/' : `${api.basePath}/draft/enable?redirect=%2F`;
    }
    const template = collection.admin?.previewPath;
    if (!template) return null;
    const resolved = template.replace(/:([a-zA-Z0-9_]+)/g, (_, key: string) => {
      if (key === 'id') return encodeURIComponent(record.id);
      const val = record[key];
      return val !== undefined && val !== null
        ? encodeURIComponent(String(val))
        : '';
    });
    if (!resolved || resolved.endsWith('/')) return null;
    const isLive = !collection.drafts || record.status === 'published';
    return isLive
      ? resolved
      : `${api.basePath}/draft/enable?redirect=${encodeURIComponent(resolved)}`;
  };

  const handleDelete = async (id: string, force = false) => {
    try {
      await api.deleteDoc(collection.slug, id, { force });
      message.success(
        force
          ? 'Permanently deleted'
          : collection.softDelete
            ? 'Moved to Trash'
            : 'Deleted',
      );
      setSelectedRowKeys((prev) => prev.filter((k) => k !== id));
      void loadDocs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await api.restoreDoc(collection.slug, id);
      message.success('Restored from Trash');
      setSelectedRowKeys((prev) => prev.filter((k) => k !== id));
      void loadDocs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const handleBulkDelete = async (force = false) => {
    try {
      await Promise.all(
        selectedRowKeys.map((id) =>
          api.deleteDoc(collection.slug, id, { force }),
        ),
      );
      message.success(
        force
          ? `Permanently deleted ${selectedRowKeys.length} item(s)`
          : collection.softDelete
            ? `Moved ${selectedRowKeys.length} item(s) to Trash`
            : `Deleted ${selectedRowKeys.length} item(s)`,
      );
      setSelectedRowKeys([]);
      void loadDocs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Bulk delete failed');
    }
  };

  const handleBulkRestore = async () => {
    try {
      await Promise.all(
        selectedRowKeys.map((id) => api.restoreDoc(collection.slug, id)),
      );
      message.success(`Restored ${selectedRowKeys.length} item(s)`);
      setSelectedRowKeys([]);
      void loadDocs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Bulk restore failed');
    }
  };

  const handleBulkStatus = async (nextStatus: 'published' | 'draft') => {
    try {
      await Promise.all(
        selectedRowKeys.map((id) =>
          api.updateDoc(collection.slug, id, {
            status: nextStatus,
            ...(nextStatus === 'published' ? { scheduledPublishAt: null } : {}),
          }),
        ),
      );
      message.success(
        nextStatus === 'published'
          ? `Published ${selectedRowKeys.length} item(s)`
          : `Moved ${selectedRowKeys.length} item(s) to draft`,
      );
      setSelectedRowKeys([]);
      void loadDocs();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Bulk status update failed',
      );
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await api.duplicateDoc(collection.slug, id);
      message.success('Duplicated as draft');
      void loadDocs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Duplicate failed');
    }
  };

  const handleImportSubmit = async () => {
    setImporting(true);
    setImportResult(null);
    try {
      let result: ImportDocumentsResult;
      if (importFile) {
        result = await api.importDocs(collection.slug, {
          file: importFile,
          mode: importMode,
        });
      } else {
        const trimmed = importRawText.trim();
        if (!trimmed) {
          message.warning('Select a JSON/CSV file or paste data to import.');
          setImporting(false);
          return;
        }
        if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
          const parsed = JSON.parse(trimmed) as unknown;
          const docs = Array.isArray(parsed)
            ? (parsed as Record<string, unknown>[])
            : ((parsed as { docs?: Record<string, unknown>[] }).docs ?? []);
          result = await api.importDocs(collection.slug, {
            docs,
            mode: importMode,
          });
        } else {
          result = await api.importDocs(collection.slug, {
            csv: trimmed,
            mode: importMode,
          });
        }
      }
      setImportResult(result);
      void loadDocs();
      if (result.failed === 0) {
        message.success(
          `Imported: ${result.created} created, ${result.updated} updated`,
        );
      } else {
        message.warning(
          `Finished with ${result.failed} error(s) (${result.created} created, ${result.updated} updated)`,
        );
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const displayColumnNames =
    visibleColumns.length > 0 ? visibleColumns : defaultColumnNames;

  const columns: ColumnsType<BaseDocument> = displayColumnNames.map((name) => {
    const def = collection.fields.find((f) => f.name === name);
    return {
      title: localizeFieldColumnLabel(name, def?.label ?? name, locale),
      dataIndex: name,
      key: name,
      sorter: true,
      ellipsis: true,
      render: (value: unknown, record: BaseDocument) => {
        if (name === 'updatedAt' || name === 'createdAt') {
          if (typeof value !== 'string') return '—';
          return new Date(value).toLocaleString();
        }
        if (name === collection.admin?.useAsTitle || name === displayColumnNames[0]) {
          if (inTrash) {
            return <span className="font-medium opacity-75">{formatCellValue(value)}</span>;
          }
          return (
            <Space size={6} wrap>
              <button
                type="button"
                onClick={() =>
                  onNavigate(`/collections/${collection.slug}/${record.id}`)
                }
                className="font-medium text-primary hover:underline"
              >
                {formatCellValue(value)}
              </button>
              {isHomepageDoc(record) && (
                <Tag color="green" className="m-0 text-[10px]">
                  {t.colHomepage}
                </Tag>
              )}
            </Space>
          );
        }
        return formatCellValue(value);
      },
    };
  });

  if (collection.drafts && !inTrash) {
    columns.push({
      title: t.colStatus,
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (status: unknown, record: BaseDocument) => {
        if (status === 'published') {
          return <Tag color="success">{t.colPublished}</Tag>;
        }
        if (typeof record.scheduledPublishAt === 'string' && record.scheduledPublishAt) {
          return (
            <Tag
              color="processing"
              title={`${t.colScheduled}: ${new Date(record.scheduledPublishAt).toLocaleString()}`}
            >
              {t.colScheduled}
            </Tag>
          );
        }
        return <Tag color="default">{t.colDraft}</Tag>;
      },
    });
  }

  if (inTrash) {
    columns.push({
      title: t.colDeletedAt,
      dataIndex: 'deletedAt',
      key: 'deletedAt',
      width: 190,
      render: (val: unknown) =>
        typeof val === 'string' ? new Date(val).toLocaleString() : '—',
    });
  }

  columns.push({
    title: t.colActions,
    key: 'actions',
    width: inTrash
      ? 160
      : collection.slug === 'pages'
        ? 210
        : collection.admin?.previewPath
          ? 175
          : canDelete || canCreate
            ? 140
            : 70,
    fixed: 'right',
    render: (_: unknown, record: BaseDocument) => {
      const previewUrl = !inTrash ? resolvePreviewUrl(record) : null;
      return inTrash ? (
        <Space size={4}>
          {canUpdate && (
            <Button
              size="small"
              type="text"
              icon={<UndoOutlined />}
              onClick={() => void handleRestore(record.id)}
            >
              {t.colRestore}
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title="Permanently delete this document? This cannot be undone."
              okText={t.colDeletePermanently}
              okButtonProps={{ danger: true }}
              onConfirm={() => void handleDelete(record.id, true)}
            >
              <Button size="small" type="text" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      ) : (
        <Space size={4}>
          {previewUrl && (
            <Button
              size="small"
              type="text"
              title={
                !collection.drafts || record.status === 'published'
                  ? 'View live page'
                  : 'Preview draft'
              }
              icon={<EyeOutlined />}
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
            />
          )}
          {collection.slug === 'pages' &&
            canUpdate &&
            !isHomepageDoc(record) && (
              <Button
                size="small"
                type="text"
                title="Set as Homepage (/)"
                icon={<HomeOutlined />}
                onClick={() => void handleSetAsHomepage(record)}
              />
            )}
          <Button
            size="small"
            type="text"
            title={t.colEdit}
            icon={<EditOutlined />}
            onClick={() =>
              onNavigate(`/collections/${collection.slug}/${record.id}`)
            }
          />
          {canCreate && (
            <Button
              size="small"
              type="text"
              title={t.colDuplicate}
              icon={<CopyOutlined />}
              onClick={() => void handleDuplicate(record.id)}
            />
          )}
          {canDelete && (
            <Popconfirm
              title={
                collection.softDelete
                  ? 'Move this document to Trash?'
                  : 'Delete this document?'
              }
              okText={collection.softDelete ? t.colTrash : t.colDelete}
              okButtonProps={{ danger: true }}
              onConfirm={() => void handleDelete(record.id)}
            >
              <Button size="small" type="text" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      );
    },
  });

  const collectionHeading = localizeCollectionLabel(
    collection.slug,
    collection.pluralLabel ?? collection.label ?? collection.slug,
    locale,
    false,
  );
  const collectionSingular = localizeCollectionLabel(
    collection.slug,
    collection.label ?? collection.slug,
    locale,
    true,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            {collectionHeading}
          </Typography.Title>
          {collection.description && (
            <Typography.Text type="secondary">
              {collection.description}
            </Typography.Text>
          )}
        </div>
        <Space wrap>
          {!inTrash &&
            collection.drafts &&
            canUpdate &&
            selectedRowKeys.length > 0 && (
              <>
                <Button
                  icon={<CheckOutlined />}
                  onClick={() => void handleBulkStatus('published')}
                >
                  {t.colPublish} ({selectedRowKeys.length})
                </Button>
                <Button
                  icon={<RollbackOutlined />}
                  onClick={() => void handleBulkStatus('draft')}
                >
                  {t.colSetDraft} ({selectedRowKeys.length})
                </Button>
              </>
            )}
          {inTrash && canUpdate && selectedRowKeys.length > 0 && (
            <Button
              icon={<UndoOutlined />}
              onClick={() => void handleBulkRestore()}
            >
              {t.colRestore} ({selectedRowKeys.length})
            </Button>
          )}
          {canDelete && selectedRowKeys.length > 0 && (
            <Popconfirm
              title={
                inTrash
                  ? `Permanently delete ${selectedRowKeys.length} item(s)? This cannot be undone.`
                  : collection.softDelete
                    ? `Move ${selectedRowKeys.length} selected item(s) to Trash?`
                    : `Delete ${selectedRowKeys.length} selected item(s)?`
              }
              okText={
                inTrash
                  ? t.colDeletePermanently
                  : collection.softDelete
                    ? t.colTrash
                    : t.colDelete
              }
              okButtonProps={{ danger: true }}
              onConfirm={() => void handleBulkDelete(inTrash)}
            >
              <Button danger icon={<DeleteOutlined />}>
                {inTrash ? t.colDeletePermanently : t.colDelete} ({selectedRowKeys.length})
              </Button>
            </Popconfirm>
          )}
          {!inTrash && (
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'json',
                    label: `${t.colExport} JSON`,
                    onClick: () => {
                      window.open(
                        api.getExportUrl(collection.slug, 'json', {
                          search: search || undefined,
                          status: collection.drafts ? statusFilter : undefined,
                        }),
                        '_blank',
                        'noopener,noreferrer',
                      );
                    },
                  },
                  {
                    key: 'csv',
                    label: `${t.colExport} CSV`,
                    onClick: () => {
                      window.open(
                        api.getExportUrl(collection.slug, 'csv', {
                          search: search || undefined,
                          status: collection.drafts ? statusFilter : undefined,
                        }),
                        '_blank',
                        'noopener,noreferrer',
                      );
                    },
                  },
                ],
              }}
            >
              <Button icon={<DownloadOutlined />}>{t.colExport}</Button>
            </Dropdown>
          )}
          {!inTrash && canCreate && (
            <Button
              icon={<UploadOutlined />}
              onClick={() => {
                setImportFile(null);
                setImportRawText('');
                setImportResult(null);
                setImportOpen(true);
              }}
            >
              {t.colImport}
            </Button>
          )}
          {!inTrash && canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => onNavigate(`/collections/${collection.slug}/new`)}
            >
              {t.colCreatePrefix} {collectionSingular}
            </Button>
          )}
        </Space>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t.colSearchPlaceholder}
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
          className="max-w-xs"
        />
        <Space wrap>
          {collection.softDelete && (
            <Segmented
              value={viewMode}
              onChange={(val) => {
                setPage(1);
                setSelectedRowKeys([]);
                setViewMode(val as 'active' | 'trash');
              }}
              options={[
                { label: t.colActive, value: 'active' },
                {
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <DeleteOutlined />
                      {t.colTrash}
                    </span>
                  ),
                  value: 'trash',
                },
              ]}
            />
          )}
          {!inTrash && collection.drafts && (
            <Segmented
              value={statusFilter}
              onChange={(val) => {
                setPage(1);
                setStatusFilter(val as DocumentStatus | 'all');
              }}
              options={[
                { label: t.colAll, value: 'all' },
                { label: t.colPublished, value: 'published' },
                { label: t.colDraft, value: 'draft' },
              ]}
            />
          )}
          <Popover
            trigger="click"
            placement="bottomRight"
            title={
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-semibold">{t.colVisibleColumns}</span>
                <button
                  type="button"
                  onClick={() => updateVisibleColumns(defaultColumnNames)}
                  className="text-xs font-normal text-primary hover:underline"
                >
                  {t.colReset}
                </button>
              </div>
            }
            content={
              <div className="flex max-h-64 min-w-[180px] flex-col gap-1.5 overflow-y-auto">
                {allToggleableColumns.map((col) => {
                  const checked = displayColumnNames.includes(col.name);
                  return (
                    <Checkbox
                      key={col.name}
                      checked={checked}
                      disabled={checked && displayColumnNames.length <= 1}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...displayColumnNames, col.name]
                          : displayColumnNames.filter((n) => n !== col.name);
                        updateVisibleColumns(next);
                      }}
                    >
                      {localizeFieldColumnLabel(col.name, col.label, locale)}
                    </Checkbox>
                  );
                })}
              </div>
            }
          >
            <Button icon={<SettingOutlined />}>{t.colColumns}</Button>
          </Popover>
          <Button
            icon={<StarOutlined />}
            onClick={() => {
              setNewViewName('');
              setSaveViewOpen(true);
            }}
          >
            {t.colSaveView}
          </Button>
          {!inTrash && (
            <Segmented
              value={layoutMode}
              onChange={(val) =>
                handleLayoutChange(val as 'table' | 'grid' | 'kanban')
              }
              options={[
                { label: t.colTable, value: 'table', icon: <TableOutlined /> },
                { label: t.colGrid, value: 'grid', icon: <AppstoreOutlined /> },
                ...(groupableFields.length > 0
                  ? [
                      {
                        label: t.colKanban,
                        value: 'kanban',
                        icon: <ProjectOutlined />,
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </Space>
      </div>

      {!inTrash && layoutMode === 'kanban' && groupableFields.length > 1 && (
        <div className="flex items-center gap-2 text-xs">
          <span className="opacity-65">{t.colGroupBy}</span>
          <Select
            size="small"
            className="min-w-[160px]"
            value={kanbanGroupField}
            onChange={setKanbanGroupField}
            options={groupableFields.map((gf) => ({
              label: gf.label,
              value: gf.name,
            }))}
          />
        </div>
      )}

      {savedViews.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider opacity-50">
            {t.colViews}
          </span>
          {savedViews.map((view) => (
            <Tag
              key={view.id}
              closable
              onClose={(e) => {
                e.preventDefault();
                deleteSavedView(view.id);
              }}
              onClick={() => applySavedView(view)}
              className="m-0 cursor-pointer transition hover:border-primary hover:text-primary"
            >
              {view.name}
            </Tag>
          ))}
        </div>
      )}

      {!inTrash && layoutMode === 'grid' ? (
        loading ? (
          <div className="flex h-48 items-center justify-center">
            <Spin size="large" />
          </div>
        ) : docs.length === 0 ? (
          <Card className="border-border">
            <Empty description={t.colNoDocs} />
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {docs.map((record) => {
                const titleKey =
                  collection.admin?.useAsTitle ?? defaultColumnNames[0] ?? 'id';
                const cardTitle = formatCellValue(record[titleKey]);
                const descField = collection.fields.find(
                  (f) =>
                    f.name === 'excerpt' ||
                    f.name === 'summary' ||
                    f.name === 'description' ||
                    f.name === 'answer',
                );
                const snippet =
                  descField && typeof record[descField.name] === 'string'
                    ? String(record[descField.name])
                    : '';
                const metaCols = displayColumnNames
                  .filter(
                    (c) =>
                      c !== titleKey &&
                      c !== descField?.name &&
                      c !== 'createdAt' &&
                      c !== 'updatedAt',
                  )
                  .slice(0, 3);
                return (
                  <Card
                    key={record.id}
                    size="small"
                    className="flex flex-col border-border transition hover:border-primary"
                    title={
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            `/collections/${collection.slug}/${record.id}`,
                          )
                        }
                        className="max-w-full truncate text-left font-semibold text-primary hover:underline"
                      >
                        {cardTitle}
                      </button>
                    }
                    extra={
                      <Space size={4}>
                        {isHomepageDoc(record) && (
                          <Tag color="green" className="m-0 text-[10px]">
                            Homepage
                          </Tag>
                        )}
                        {collection.drafts && (
                          <Tag
                            color={
                              record.status === 'published'
                                ? 'success'
                                : 'default'
                            }
                            className="m-0 text-[10px]"
                          >
                            {record.status === 'published'
                              ? 'Published'
                              : 'Draft'}
                          </Tag>
                        )}
                      </Space>
                    }
                  >
                    <div className="flex flex-1 flex-col gap-3">
                      {snippet && (
                        <p className="line-clamp-2 text-xs opacity-70">
                          {snippet}
                        </p>
                      )}
                      {metaCols.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {metaCols.map((mc) => {
                            const fDef = collection.fields.find(
                              (f) => f.name === mc,
                            );
                            return (
                              <Tag key={mc} className="m-0 text-[10px]">
                                <span className="opacity-60">
                                  {fDef?.label ?? mc}:
                                </span>{' '}
                                {formatCellValue(record[mc])}
                              </Tag>
                            );
                          })}
                        </div>
                      )}
                      <div className="mt-auto flex items-center justify-between border-t border-border pt-2">
                        <span className="font-mono text-[10px] opacity-50">
                          {record.updatedAt
                            ? new Date(record.updatedAt).toLocaleDateString()
                            : record.id.slice(0, 8)}
                        </span>
                        <Space size={2}>
                          {(() => {
                            const cardPreviewUrl = resolvePreviewUrl(record);
                            return cardPreviewUrl ? (
                              <Button
                                size="small"
                                type="text"
                                title={
                                  !collection.drafts ||
                                  record.status === 'published'
                                    ? 'View live page'
                                    : 'Preview draft'
                                }
                                icon={<EyeOutlined />}
                                href={cardPreviewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              />
                            ) : null;
                          })()}
                          {collection.slug === 'pages' &&
                            canUpdate &&
                            !isHomepageDoc(record) && (
                              <Button
                                size="small"
                                type="text"
                                title="Set as Homepage (/)"
                                icon={<HomeOutlined />}
                                onClick={() => void handleSetAsHomepage(record)}
                              />
                            )}
                          <Button
                            size="small"
                            type="text"
                            icon={<EditOutlined />}
                            onClick={() =>
                              onNavigate(
                                `/collections/${collection.slug}/${record.id}`,
                              )
                            }
                          />
                          {canCreate && (
                            <Button
                              size="small"
                              type="text"
                              icon={<CopyOutlined />}
                              onClick={() => void handleDuplicate(record.id)}
                            />
                          )}
                          {canDelete && (
                            <Popconfirm
                              title="Delete this document?"
                              okText="Delete"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => void handleDelete(record.id)}
                            >
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                              />
                            </Popconfirm>
                          )}
                        </Space>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )
      ) : !inTrash && layoutMode === 'kanban' && groupableFields.length > 0 ? (
        loading ? (
          <div className="flex h-48 items-center justify-center">
            <Spin size="large" />
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-3">
            {(() => {
              const activeGroup =
                groupableFields.find((g) => g.name === kanbanGroupField) ??
                groupableFields[0]!;
              const knownValues = new Set(
                activeGroup.options.map((o) => o.value),
              );
              const columnsDef = [
                ...activeGroup.options,
                ...(docs.some(
                  (d) => !knownValues.has(String(d[activeGroup.name] ?? '')),
                )
                  ? [{ label: 'Unassigned', value: '' }]
                  : []),
              ];
              const titleKey =
                collection.admin?.useAsTitle ?? defaultColumnNames[0] ?? 'id';
              return columnsDef.map((colDef) => {
                const colDocs = docs.filter((d) => {
                  const val = String(d[activeGroup.name] ?? '');
                  if (colDef.value === '') {
                    return !knownValues.has(val);
                  }
                  return val === colDef.value;
                });
                const isOver = dragOverColumn === colDef.value;
                return (
                  <div
                    key={colDef.value || '__unassigned__'}
                    onDragOver={(e) => {
                      if (!canUpdate || !draggingDocId) return;
                      e.preventDefault();
                      setDragOverColumn(colDef.value);
                    }}
                    onDragLeave={() => {
                      if (dragOverColumn === colDef.value) {
                        setDragOverColumn(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverColumn(null);
                      if (canUpdate && draggingDocId && colDef.value !== '') {
                        void handleKanbanDrop(draggingDocId, colDef.value);
                      }
                      setDraggingDocId(null);
                    }}
                    className={`flex w-72 shrink-0 flex-col gap-2.5 rounded-xl border p-3 transition ${
                      isOver
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-surface/60'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-semibold">
                        {colDef.label}
                      </span>
                      <Tag className="m-0 font-mono text-[10px]">
                        {colDocs.length}
                      </Tag>
                    </div>
                    <div className="flex flex-col gap-2">
                      {colDocs.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border py-6 text-center text-[11px] opacity-45">
                          Drop card here
                        </div>
                      ) : (
                        colDocs.map((doc) => (
                          <div
                            key={doc.id}
                            draggable={canUpdate}
                            onDragStart={() => setDraggingDocId(doc.id)}
                            onDragEnd={() => {
                              setDraggingDocId(null);
                              setDragOverColumn(null);
                            }}
                            onClick={() =>
                              onNavigate(
                                `/collections/${collection.slug}/${doc.id}`,
                              )
                            }
                            className={`cursor-pointer rounded-lg border border-border bg-surface p-3 shadow-sm transition hover:border-primary ${
                              draggingDocId === doc.id ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="font-medium text-xs leading-snug">
                              {formatCellValue(doc[titleKey])}
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[10px] opacity-55">
                              <span className="truncate font-mono">
                                {doc.updatedAt
                                  ? new Date(doc.updatedAt).toLocaleDateString()
                                  : doc.id.slice(0, 8)}
                              </span>
                              {collection.drafts &&
                                activeGroup.name !== 'status' && (
                                  <Tag
                                    color={
                                      doc.status === 'published'
                                        ? 'success'
                                        : 'default'
                                    }
                                    className="m-0 text-[9px] leading-3"
                                  >
                                    {doc.status === 'published'
                                      ? 'Live'
                                      : 'Draft'}
                                  </Tag>
                                )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )
      ) : (
      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={docs}
        scroll={{ x: 'max-content' }}
        rowSelection={
          canDelete || (collection.drafts && canUpdate)
            ? {
                selectedRowKeys,
                onChange: (keys) => setSelectedRowKeys(keys.map(String)),
              }
            : undefined
        }
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          showTotal: (t) => `${t} total`,
        }}
        onChange={(pagination, _filters, sorter) => {
          setPage(pagination.current ?? 1);
          setLimit(pagination.pageSize ?? 20);
          if (!Array.isArray(sorter) && sorter.field && sorter.order) {
            const fieldName = String(sorter.field);
            setSort(sorter.order === 'descend' ? `-${fieldName}` : fieldName);
          }
        }}
      />
      )}

      <Modal
        open={importOpen}
        title={`Import ${collection.pluralLabel ?? collection.label ?? collection.slug}`}
        onCancel={() => setImportOpen(false)}
        onOk={() => void handleImportSubmit()}
        confirmLoading={importing}
        okText="Run Import"
        width={600}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium opacity-70">Import Mode</div>
            <Segmented
              value={importMode}
              onChange={(val) => setImportMode(val as 'create' | 'upsert')}
              options={[
                { label: 'Create New', value: 'create' },
                { label: 'Upsert (Match ID / Unique Field)', value: 'upsert' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium opacity-70">
              Upload JSON or CSV file
            </div>
            <input
              type="file"
              accept=".json,.csv,application/json,text/csv"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] ?? null);
              }}
              className="block w-full rounded-lg border border-border bg-canvas/50 p-2 text-xs"
            />
            {importFile && (
              <div className="text-xs opacity-70">
                Selected: <span className="font-mono">{importFile.name}</span> (
                {(importFile.size / 1024).toFixed(1)} KB)
              </div>
            )}
          </div>

          {!importFile && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium opacity-70">
                Or paste JSON array / CSV text
              </div>
              <Input.TextArea
                rows={6}
                className="font-mono text-xs"
                placeholder={'[{"title": "Hello World"}]\n\nor:\ntitle,slug\nHello World,hello-world'}
                value={importRawText}
                onChange={(e) => setImportRawText(e.target.value)}
              />
            </div>
          )}

          {importResult && (
            <Alert
              type={importResult.failed > 0 ? 'warning' : 'success'}
              title={`Created: ${importResult.created} · Updated: ${importResult.updated} · Failed: ${importResult.failed}`}
              description={
                importResult.errors.length > 0 ? (
                  <ul className="m-0 mt-1 max-h-32 list-disc overflow-y-auto pl-4 text-xs">
                    {importResult.errors.slice(0, 10).map((err) => (
                      <li key={err.index}>
                        Row {err.index + 1}: {err.message}
                      </li>
                    ))}
                  </ul>
                ) : undefined
              }
            />
          )}
        </div>
      </Modal>

      <Modal
        open={saveViewOpen}
        destroyOnHidden
        title="Save Filter View"
        onCancel={() => setSaveViewOpen(false)}
        onOk={handleSaveView}
        okText="Save View"
      >
        <div className="space-y-3">
          <Typography.Text type="secondary" className="block text-xs">
            Saves current search query, status filter, sort order, and visible columns in your browser for this collection.
          </Typography.Text>
          <Input
            placeholder="e.g. Draft Terbaru"
            value={newViewName}
            onChange={(e) => setNewViewName(e.target.value)}
            onPressEnter={handleSaveView}
          />
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <Tag>Sort: {sort}</Tag>
            {collection.drafts && <Tag>Status: {statusFilter}</Tag>}
            {search && <Tag>Search: {search}</Tag>}
            <Tag>{displayColumnNames.length} column(s)</Tag>
          </div>
        </div>
      </Modal>
    </div>
  );
}
