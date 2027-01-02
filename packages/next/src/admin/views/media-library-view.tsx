'use client';

import {
  AppstoreOutlined,
  AudioOutlined,
  CloudUploadOutlined,
  CopyOutlined,
  DeleteOutlined,
  ExportOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FolderOutlined,
  InboxOutlined,
  LinkOutlined,
  ReloadOutlined,
  ScissorOutlined,
  SearchOutlined,
  UnorderedListOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import type { BaseDocument, MediaUsageRef } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Input,
  Popconfirm,
  Segmented,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ImageOptimizerModal } from '../components/image-optimizer-modal.js';
import type { RVCMSApiClient } from '../lib/api-client.js';
import {
  autoCompressImageFile,
  shouldAutoCompressImage,
} from '../lib/auto-optimize-image.js';
import { useAdminUiPrefs } from '../lib/admin-ui-prefs.js';

export interface MediaLibraryViewProps {
  api: RVCMSApiClient;
  supportsPresign: boolean;
  storageProvider?: string;
}

type MediaKind = 'image' | 'video' | 'audio' | 'document' | 'other';
type KindFilter = 'all' | MediaKind;
type SortKey = '-createdAt' | 'createdAt' | 'filename' | '-size';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getMediaKind(mimeType: unknown): MediaKind {
  const mime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    mime === 'application/json'
  ) {
    return 'document';
  }
  return 'other';
}

function getFileExtension(filename: unknown, mimeType: unknown): string {
  if (typeof filename === 'string' && filename.includes('.')) {
    const ext = filename.split('.').pop()?.trim().toUpperCase();
    if (ext && ext.length <= 5) return ext;
  }
  if (typeof mimeType === 'string' && mimeType.includes('/')) {
    const sub = mimeType.split('/')[1]?.split('+')[0]?.toUpperCase();
    if (sub && sub.length <= 5) return sub;
  }
  return 'FILE';
}

function renderKindIcon(kind: MediaKind, mimeType: unknown, className = 'text-3xl'): ReactNode {
  const mime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
  if (kind === 'video') return <VideoCameraOutlined className={className} />;
  if (kind === 'audio') return <AudioOutlined className={className} />;
  if (kind === 'document') {
    if (mime === 'application/pdf') return <FilePdfOutlined className={className} />;
    return <FileTextOutlined className={className} />;
  }
  return <FileOutlined className={className} />;
}

const PREVIEW_STAGE_CLASS =
  'bg-canvas bg-[radial-gradient(var(--ant-color-border)_1px,transparent_1px)] [background-size:12px_12px]';

export function MediaLibraryView({
  api,
  supportsPresign,
  storageProvider,
}: MediaLibraryViewProps) {
  const { message } = App.useApp();
  const { t } = useAdminUiPrefs();
  const [items, setItems] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFolder, setUploadFolder] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [sort, setSort] = useState<SortKey>('-createdAt');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [active, setActive] = useState<BaseDocument | null>(null);
  const [altDraft, setAltDraft] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [usages, setUsages] = useState<MediaUsageRef[]>([]);
  const [usagesLoading, setUsagesLoading] = useState(false);
  const optimizeInputRef = useRef<HTMLInputElement | null>(null);
  const [optimizeFile, setOptimizeFile] = useState<File | null>(null);
  const [uploadingOptimized, setUploadingOptimized] = useState(false);
  const [autoCompress, setAutoCompress] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem('rvcms-media-auto-compress');
      if (saved === '0') setAutoCompress(false);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleAutoCompress = (checked: boolean) => {
    setAutoCompress(checked);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('rvcms-media-auto-compress', checked ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    }
  };

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listDocs('media', {
        limit: 100,
        search: search.trim() || undefined,
        sort,
      });
      setItems(res.docs);
      setSelectedIds((prev) =>
        prev.filter((id) => res.docs.some((doc) => doc.id === id)),
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load media',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message, search, sort]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  const counts = useMemo(() => {
    const c = { all: items.length, image: 0, video: 0, audio: 0, document: 0, other: 0 };
    for (const item of items) {
      c[getMediaKind(item.mimeType)]++;
    }
    return c;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (kindFilter === 'all') return items;
    return items.filter((item) => getMediaKind(item.mimeType) === kindFilter);
  }, [items, kindFilter]);

  const totalBytes = useMemo(
    () => items.reduce((acc, item) => acc + Number(item.size ?? 0), 0),
    [items],
  );

  const openDetail = (doc: BaseDocument) => {
    setActive(doc);
    setAltDraft(typeof doc.alt === 'string' ? doc.alt : '');
    setCaptionDraft(typeof doc.caption === 'string' ? doc.caption : '');
    setUsages([]);
    setUsagesLoading(true);
    api
      .getMediaUsages(doc.id)
      .then((res) => setUsages(res.usages))
      .catch(() => setUsages([]))
      .finally(() => setUsagesLoading(false));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveMeta = async () => {
    if (!active) return;
    setSavingMeta(true);
    try {
      const updated = await api.updateDoc('media', active.id, {
        alt: altDraft.trim(),
        caption: captionDraft.trim(),
      });
      setActive(updated);
      setItems((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      message.success('Media metadata saved');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteMedia(id);
      message.success('Asset deleted');
      setItems((prev) => prev.filter((item) => item.id !== id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (active?.id === id) setActive(null);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const targets = [...selectedIds];
      await Promise.all(targets.map((id) => api.deleteMedia(id)));
      setItems((prev) => prev.filter((item) => !targets.includes(item.id)));
      if (active && targets.includes(active.id)) setActive(null);
      setSelectedIds([]);
      message.success(`Deleted ${targets.length} asset(s)`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Bulk delete failed');
    } finally {
      setBulkDeleting(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success(`${label} copied`);
    } catch {
      message.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  const showDropzone = uploadOpen || dragActive || (!loading && items.length === 0 && !search);
  const metaDirty = Boolean(
    active &&
      (altDraft !== (typeof active.alt === 'string' ? active.alt : '') ||
        captionDraft !==
          (typeof active.caption === 'string' ? active.caption : '')),
  );

  const activeKind = active ? getMediaKind(active.mimeType) : 'other';
  const activeUrl = typeof active?.url === 'string' ? active.url : '';
  const activeMarkdown = active
    ? `![${String(active.alt ?? active.filename ?? '').replaceAll(']', '')}](${activeUrl})`
    : '';

  return (
    <div
      className="space-y-4"
      onDragEnter={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          setDragActive(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setDragActive(false);
        }
      }}
      onDrop={() => setDragActive(false)}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Typography.Title level={3} className="!mb-0 !tracking-tight">
              {t.mediaLibrary}
            </Typography.Title>
            <Tag color={supportsPresign ? 'success' : 'default'} className="m-0">
              {supportsPresign ? t.mediaS3Presigned : t.mediaLocalStorage}
            </Tag>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-foreground/55">
            <span>{items.length} asset(s)</span>
            <span>·</span>
            <span>{formatBytes(totalBytes)}</span>
            <span>·</span>
            <span className="uppercase">{storageProvider ?? 'local'}</span>
          </div>
        </div>

        <Space size={8} wrap>
          <input
            ref={optimizeInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = '';
              if (f) setOptimizeFile(f);
            }}
          />
          <Button
            icon={<ScissorOutlined />}
            onClick={() => optimizeInputRef.current?.click()}
          >
            {t.mediaOptimizeImage}
          </Button>
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void loadMedia()}
          >
            {t.refresh}
          </Button>
          <Button
            type={uploadOpen ? 'default' : 'primary'}
            icon={<CloudUploadOutlined />}
            onClick={() => setUploadOpen((prev) => !prev)}
          >
            {uploadOpen ? t.mediaHideUpload : t.mediaUploadFiles}
          </Button>
        </Space>
      </div>

      {/* Collapsible Upload Dropzone */}
      {showDropzone && (
        <div
          className={`rounded-xl border border-dashed bg-surface p-4 transition-colors ${
            dragActive ? 'border-primary bg-primary/5' : 'border-border'
          }`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-foreground/75">
              {uploadingCount > 0
                ? `${t.mediaUploading} ${uploadingCount}...`
                : t.mediaDropHint}
            </div>
            <Space wrap size={10}>
              <Tooltip title={t.mediaAutoOptimizeTooltip}>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground/70">
                  <Switch
                    size="small"
                    checked={autoCompress}
                    onChange={toggleAutoCompress}
                  />
                  <span>{t.mediaAutoOptimizeLabel}</span>
                </label>
              </Tooltip>
              <Input
                size="small"
                allowClear
                prefix={<FolderOutlined className="opacity-50" />}
                placeholder={t.mediaFolderPlaceholder}
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
                className="w-56"
              />
            </Space>
          </div>
          <Upload.Dragger
            multiple
            showUploadList={false}
            disabled={uploadingCount > 0}
            className="!bg-canvas/50"
            customRequest={async ({ file, onSuccess, onError }) => {
              setUploadingCount((n) => n + 1);
              try {
                let targetFile = file as File;
                let compressionNote = '';
                if (autoCompress && shouldAutoCompressImage(targetFile)) {
                  const res = await autoCompressImageFile(targetFile);
                  if (res.compressed) {
                    targetFile = res.file;
                    compressionNote = ` (${formatBytes(res.originalBytes)} → ${formatBytes(res.finalBytes)})`;
                  }
                }
                const doc = await api.uploadMedia(
                  targetFile,
                  { folder: uploadFolder.trim() || undefined },
                  supportsPresign,
                );
                setItems((prev) => [doc, ...prev]);
                message.success(
                  `Uploaded "${String(doc.filename)}"${compressionNote}`,
                );
                onSuccess?.(doc);
              } catch (err) {
                const error =
                  err instanceof Error ? err : new Error('Upload failed');
                message.error(error.message);
                onError?.(error);
              } finally {
                setUploadingCount((n) => Math.max(0, n - 1));
                setDragActive(false);
              }
            }}
          >
            <div className="py-2">
              <p className="mb-1 text-2xl text-primary">
                <InboxOutlined />
              </p>
              <p className="mb-0.5 text-sm font-medium text-foreground">
                {uploadingCount > 0
                  ? `${t.mediaUploading} ${uploadingCount}...`
                  : t.mediaDropzoneTitle}
              </p>
              <p className="mb-0 text-xs text-foreground/50">
                {supportsPresign
                  ? t.mediaDropzoneS3Desc
                  : t.mediaDropzoneLocalDesc}
              </p>
            </div>
          </Upload.Dragger>
        </div>
      )}

      {/* Unified Filter & Action Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            allowClear
            prefix={<SearchOutlined className="opacity-50" />}
            placeholder={t.mediaSearchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-64"
          />
          <Segmented
            value={kindFilter}
            onChange={(val) => setKindFilter(val as KindFilter)}
            options={[
              { label: `${t.mediaFilterAll} (${counts.all})`, value: 'all' },
              { label: `${t.mediaFilterImages} (${counts.image})`, value: 'image' },
              { label: `${t.mediaFilterDocs} (${counts.document})`, value: 'document' },
              ...(counts.video > 0
                ? [{ label: `${t.mediaFilterVideo} (${counts.video})`, value: 'video' }]
                : []),
              ...(counts.audio > 0
                ? [{ label: `${t.mediaFilterAudio} (${counts.audio})`, value: 'audio' }]
                : []),
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
          <Select<SortKey>
            value={sort}
            onChange={setSort}
            popupMatchSelectWidth={false}
            className="min-w-[140px]"
            options={[
              { label: t.mediaSortNewest, value: '-createdAt' },
              { label: t.mediaSortOldest, value: 'createdAt' },
              { label: t.mediaSortName, value: 'filename' },
              { label: t.mediaSortLargest, value: '-size' },
            ]}
          />
          <Segmented
            value={viewMode}
            onChange={(val) => setViewMode(val as 'grid' | 'list')}
            options={[
              { value: 'grid', icon: <AppstoreOutlined /> },
              { value: 'list', icon: <UnorderedListOutlined /> },
            ]}
          />
        </div>
      </div>

      {/* Contextual Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-semibold text-primary">
              {selectedIds.length} {t.mediaSelected}
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedIds(filteredItems.map((item) => item.id))
              }
              className="text-xs font-medium text-foreground/70 hover:text-primary hover:underline"
            >
              {t.mediaSelectAll} ({filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-foreground/70 hover:text-primary hover:underline"
            >
              {t.mediaClear}
            </button>
          </div>
          <Popconfirm
            title={`Delete ${selectedIds.length} selected asset(s) permanently?`}
            okText={t.mediaDeleteSelected}
            okButtonProps={{ danger: true }}
            onConfirm={() => void handleBulkDelete()}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              loading={bulkDeleting}
            >
              {t.mediaDeleteSelected}
            </Button>
          </Popconfirm>
        </div>
      )}

      {/* Main Asset View */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-xl border border-border bg-surface p-3"
            >
              <Skeleton.Node active className="!h-28 !w-full" />
              <Skeleton active paragraph={{ rows: 1 }} title={false} className="mt-3" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface py-14">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              search || kindFilter !== 'all'
                ? t.mediaEmptyFiltered
                : t.mediaEmptyDefault
            }
          >
            {(search || kindFilter !== 'all') && (
              <Button
                onClick={() => {
                  setSearch('');
                  setKindFilter('all');
                }}
              >
                {t.mediaResetFilters}
              </Button>
            )}
          </Empty>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredItems.map((item) => {
            const kind = getMediaKind(item.mimeType);
            const ext = getFileExtension(item.filename, item.mimeType);
            const url = typeof item.url === 'string' ? item.url : '';
            const isSelected = selectedIds.includes(item.id);

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => openDetail(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openDetail(item);
                  }
                }}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-surface text-left transition-all duration-150 hover:border-primary/60 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-primary ${
                  isSelected
                    ? 'border-primary ring-2 ring-primary/40'
                    : 'border-border'
                }`}
              >
                {/* Preview Stage */}
                <div
                  className={`relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-border/60 ${PREVIEW_STAGE_CLASS}`}
                >
                  {kind === 'image' && url ? (
                    <img
                      src={url}
                      alt={String(item.alt ?? item.filename ?? '')}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-foreground/45">
                      {renderKindIcon(kind, item.mimeType, 'text-4xl')}
                      <span className="rounded bg-surface/90 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-foreground/70 ring-1 ring-border">
                        {ext}
                      </span>
                    </div>
                  )}

                  {/* Top-left selection checkbox */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute left-2 top-2 rounded-md bg-surface/90 p-1 leading-none shadow-sm backdrop-blur transition-opacity ${
                      isSelected
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <Checkbox
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                    />
                  </div>

                  {/* Top-right hover quick actions */}
                  {url && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Tooltip title="Copy URL">
                        <button
                          type="button"
                          onClick={() => void copyText(url, 'URL')}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface/95 text-xs text-foreground shadow-sm backdrop-blur transition hover:border-primary hover:text-primary"
                        >
                          <LinkOutlined />
                        </button>
                      </Tooltip>
                      <Tooltip title="Open original">
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface/95 text-xs text-foreground shadow-sm backdrop-blur transition hover:border-primary hover:text-primary"
                        >
                          <ExportOutlined />
                        </a>
                      </Tooltip>
                    </div>
                  )}
                </div>

                {/* Metadata Footer */}
                <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                  <div
                    className="truncate text-xs font-medium text-foreground"
                    title={String(item.filename ?? item.id)}
                  >
                    {String(item.filename ?? item.id)}
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-foreground/55">
                    <span>
                      {formatBytes(Number(item.size ?? 0))} · {ext}
                    </span>
                    <span className="uppercase">
                      {String(item.storageProvider ?? '')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <Table<BaseDocument>
            rowKey="id"
            loading={loading}
            dataSource={filteredItems}
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 20, showSizeChanger: true }}
            rowSelection={{
              selectedRowKeys: selectedIds,
              onChange: (keys) => setSelectedIds(keys.map(String)),
            }}
            columns={[
              {
                title: t.mediaColAsset,
                key: 'asset',
                render: (_: unknown, record: BaseDocument) => {
                  const kind = getMediaKind(record.mimeType);
                  const url = typeof record.url === 'string' ? record.url : '';
                  return (
                    <button
                      type="button"
                      onClick={() => openDetail(record)}
                      className="flex items-center gap-3 text-left"
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border ${PREVIEW_STAGE_CLASS}`}
                      >
                        {kind === 'image' && url ? (
                          <img
                            src={url}
                            alt={String(record.alt ?? record.filename ?? '')}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          renderKindIcon(kind, record.mimeType, 'text-lg opacity-60')
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="max-w-[260px] truncate text-sm font-medium text-foreground hover:text-primary">
                          {String(record.filename ?? record.id)}
                        </div>
                        {typeof record.alt === 'string' && record.alt.trim() && (
                          <div className="max-w-[260px] truncate text-xs text-foreground/55">
                            {record.alt}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                },
              },
              {
                title: t.mediaColType,
                dataIndex: 'mimeType',
                key: 'mimeType',
                width: 170,
                render: (v: unknown, record: BaseDocument) => (
                  <Tag className="font-mono text-[11px]">
                    {getFileExtension(record.filename, v)}
                  </Tag>
                ),
              },
              {
                title: t.mediaColSize,
                dataIndex: 'size',
                key: 'size',
                width: 110,
                render: (v: unknown) => (
                  <span className="font-mono text-xs">
                    {formatBytes(Number(v ?? 0))}
                  </span>
                ),
              },
              {
                title: t.mediaColStorage,
                dataIndex: 'storageProvider',
                key: 'storageProvider',
                width: 100,
                render: (v: unknown) => (
                  <Tag className="m-0 uppercase text-[10px]">
                    {String(v ?? '')}
                  </Tag>
                ),
              },
              {
                title: t.mediaColUploaded,
                dataIndex: 'createdAt',
                key: 'createdAt',
                width: 170,
                render: (v: unknown) =>
                  typeof v === 'string'
                    ? new Date(v).toLocaleDateString()
                    : '—',
              },
              {
                title: t.mediaColActions,
                key: 'actions',
                width: 140,
                fixed: 'right',
                render: (_: unknown, record: BaseDocument) => {
                  const url = typeof record.url === 'string' ? record.url : '';
                  return (
                    <Space size={4}>
                      {url && (
                        <Tooltip title="Copy URL">
                          <Button
                            size="small"
                            type="text"
                            icon={<CopyOutlined />}
                            onClick={() => void copyText(url, 'URL')}
                          />
                        </Tooltip>
                      )}
                      <Button
                        size="small"
                        type="text"
                        onClick={() => openDetail(record)}
                      >
                        {t.mediaDetails}
                      </Button>
                      <Popconfirm
                        title="Delete this asset permanently?"
                        okText={t.mediaDelete}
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
                    </Space>
                  );
                },
              },
            ]}
          />
        </div>
      )}

      {/* Asset Inspector Drawer */}
      <Drawer
        open={Boolean(active)}
        title={
          <span className="block max-w-[260px] truncate text-sm font-semibold">
            {String(active?.filename ?? t.mediaAssetDetails)}
          </span>
        }
        size="default"
        onClose={() => setActive(null)}
        extra={
          active && (
            <Popconfirm
              title="Delete this file permanently?"
              description={
                usages.length > 0
                  ? `Warning: currently used in ${usages.length} document(s)/global(s). Deleting it may break images.`
                  : undefined
              }
              okText={t.mediaDelete}
              okButtonProps={{ danger: true }}
              onConfirm={() => void handleDelete(active.id)}
            >
              <Button size="small" danger icon={<DeleteOutlined />}>
                {t.mediaDelete}
              </Button>
            </Popconfirm>
          )
        }
      >
        {active && (
          <div className="space-y-5">
            {/* Preview */}
            <div
              className={`relative flex h-56 items-center justify-center overflow-hidden rounded-xl border border-border ${PREVIEW_STAGE_CLASS}`}
            >
              {activeKind === 'image' && activeUrl ? (
                <img
                  src={activeUrl}
                  alt={String(active.alt ?? active.filename ?? '')}
                  className="max-h-full max-w-full object-contain"
                />
              ) : activeKind === 'video' && activeUrl ? (
                <video
                  src={activeUrl}
                  controls
                  className="max-h-full max-w-full"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-foreground/50">
                  {renderKindIcon(activeKind, active.mimeType, 'text-5xl')}
                  <Tag className="m-0 font-mono">
                    {getFileExtension(active.filename, active.mimeType)}
                  </Tag>
                </div>
              )}
              {activeUrl && (
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-border bg-surface/95 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur transition hover:border-primary hover:text-primary"
                >
                  <ExportOutlined />
                  {t.mediaOpen}
                </a>
              )}
            </div>

            {/* Quick Copy URL & Markdown */}
            {activeUrl && (
              <div className="space-y-2">
                <Space.Compact className="w-full">
                  <Input
                    readOnly
                    value={activeUrl}
                    className="font-mono text-xs"
                  />
                  <Button
                    icon={<CopyOutlined />}
                    onClick={() => void copyText(activeUrl, 'URL')}
                  >
                    {t.mediaCopy}
                  </Button>
                </Space.Compact>
                {activeKind === 'image' && (
                  <Button
                    block
                    size="small"
                    icon={<LinkOutlined />}
                    onClick={() => void copyText(activeMarkdown, 'Markdown')}
                  >
                    {t.mediaCopyMarkdown}
                  </Button>
                )}
              </div>
            )}

            {/* Technical Specs Grid */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-canvas/50 p-3 text-xs">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-foreground/50">
                  Size
                </div>
                <div className="mt-0.5 font-mono font-medium">
                  {formatBytes(Number(active.size ?? 0))}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-foreground/50">
                  Storage
                </div>
                <div className="mt-0.5">
                  <Tag className="m-0 font-mono text-[10px] uppercase">
                    {String(active.storageProvider ?? '')}
                  </Tag>
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[10px] uppercase tracking-wider text-foreground/50">
                  MIME Type
                </div>
                <div className="mt-0.5 font-mono font-medium">
                  {String(active.mimeType ?? '—')}
                </div>
              </div>
              {typeof active.key === 'string' && (
                <div className="col-span-2">
                  <div className="text-[10px] uppercase tracking-wider text-foreground/50">
                    Storage Key
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-foreground/75">
                    {active.key}
                  </div>
                </div>
              )}
              <div className="col-span-2">
                <div className="text-[10px] uppercase tracking-wider text-foreground/50">
                  Uploaded
                </div>
                <div className="mt-0.5 font-medium">
                  {new Date(active.createdAt).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Usage Check */}
            <div className="space-y-2 border-t border-border pt-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-foreground/60">
                {t.mediaUsedIn}
              </div>
              {usagesLoading ? (
                <div className="text-xs text-foreground/50">
                  {t.mediaScanningUsages}
                </div>
              ) : usages.length === 0 ? (
                <Tag color="success" className="m-0">
                  {t.mediaNotReferenced}
                </Tag>
              ) : (
                <div className="space-y-2">
                  <Alert
                    type="warning"
                    showIcon
                    title={`Referenced in ${usages.length} place(s)`}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {usages.map((u, idx) => (
                      <Tag
                        key={`${u.kind}:${u.slug}:${u.id ?? idx}`}
                        color={u.kind === 'global' ? 'purple' : 'blue'}
                        className="m-0 text-xs"
                      >
                        {u.kind === 'global' ? 'Global' : u.slug}: {u.title}
                      </Tag>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Metadata Form */}
            <div className="space-y-3 border-t border-border pt-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  {t.mediaAltText}
                </label>
                <Input
                  value={altDraft}
                  onChange={(e) => setAltDraft(e.target.value)}
                  placeholder={t.mediaAltPlaceholder}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  {t.mediaCaption}
                </label>
                <Input.TextArea
                  rows={3}
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  placeholder={t.mediaCaptionPlaceholder}
                />
              </div>

              <Button
                type="primary"
                block
                disabled={!metaDirty}
                loading={savingMeta}
                onClick={() => void handleSaveMeta()}
              >
                {metaDirty ? t.mediaSaveMetadata : t.mediaMetadataSaved}
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <ImageOptimizerModal
        open={Boolean(optimizeFile)}
        file={optimizeFile}
        uploading={uploadingOptimized}
        onCancel={() => setOptimizeFile(null)}
        onConfirm={async (optimizedFile) => {
          setUploadingOptimized(true);
          try {
            await api.uploadMedia(
              optimizedFile,
              { folder: uploadFolder.trim() || undefined },
              supportsPresign,
            );
            message.success(`Uploaded optimized image: ${optimizedFile.name}`);
            setOptimizeFile(null);
            await loadMedia();
          } catch (err) {
            message.error(
              err instanceof Error ? err.message : 'Optimized upload failed',
            );
          } finally {
            setUploadingOptimized(false);
          }
        }}
      />
    </div>
  );
}
