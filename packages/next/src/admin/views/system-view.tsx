'use client';

import {
  ApiOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
  DownloadOutlined,
  EyeOutlined,
  ReloadOutlined,
  UploadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type {
  RestoreBackupResult,
  RVCMSPluginSummary,
  SystemDiagnosticsSummary,
} from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  Popconfirm,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface SystemViewProps {
  api: RVCMSApiClient;
  onNavigate: (path: string) => void;
  onSchemaChanged?: () => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

const SYSTEM_ROUTES: Record<string, string> = {
  users: '/users',
  roles: '/roles',
  menus: '/menus',
  forms: '/forms',
  redirects: '/redirects',
  webhooks: '/webhooks',
  content_types: '/content-types',
  media: '/media',
  audit_logs: '/activity',
};

export function SystemView({
  api,
  onNavigate,
  onSchemaChanged,
}: SystemViewProps) {
  const { message } = App.useApp();
  const [diag, setDiag] = useState<SystemDiagnosticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreText, setRestoreText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] =
    useState<RestoreBackupResult | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSystemDiagnostics();
      setDiag(data);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load diagnostics',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const handleRestore = async (dryRun: boolean) => {
    let raw = restoreText;
    if (!raw && restoreFile) {
      raw = await restoreFile.text();
    }
    if (!raw.trim()) {
      message.warning('Choose a backup .json file first');
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      message.error('Invalid JSON backup file');
      return;
    }

    setRestoring(true);
    setRestoreResult(null);
    try {
      const res = await api.restoreSystemBackup(parsed, dryRun);
      setRestoreResult(res);
      if (dryRun) {
        message.info('Dry run completed — no data was modified');
      } else {
        message.success('Backup restored successfully');
        await Promise.all([
          loadDiagnostics(),
          Promise.resolve(onSchemaChanged?.()),
        ]);
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to restore backup',
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            System &amp; Backup
          </Typography.Title>
          <Typography.Text type="secondary">
            Live diagnostics, module counts, storage usage, and full JSON backup / restore snapshots.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void loadDiagnostics()}
          >
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            href={api.getSystemBackupUrl()}
            target="_blank"
            rel="noopener noreferrer"
          >
            Download Full Backup
          </Button>
        </Space>
      </div>

      {loading && !diag ? (
        <div className="flex h-48 items-center justify-center">
          <Spin size="large" />
        </div>
      ) : diag ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card size="small" className="border-border">
              <div className="text-[11px] uppercase tracking-wider opacity-55">
                Database
              </div>
              <div className="mt-1 flex items-center gap-2 text-lg font-semibold">
                <DatabaseOutlined className="text-primary" />
                <span className="capitalize">{diag.db.dialect}</span>
              </div>
              <div className="mt-1 font-mono text-[11px] opacity-60">
                Node {diag.nodeVersion} · up {formatUptime(diag.uptimeSeconds)}
              </div>
            </Card>

            <Card size="small" className="border-border">
              <div className="text-[11px] uppercase tracking-wider opacity-55">
                Storage &amp; Media
              </div>
              <div className="mt-1 flex items-center gap-2 text-lg font-semibold">
                <CloudServerOutlined className="text-primary" />
                <span className="uppercase">
                  {diag.storage?.provider ?? 'none'}
                </span>
              </div>
              <div className="mt-1 text-[11px] opacity-60">
                {diag.counts.system.media ?? 0} file(s) ·{' '}
                {formatBytes(diag.totalMediaBytes)}
              </div>
            </Card>

            <Card size="small" className="border-border">
              <div className="text-[11px] uppercase tracking-wider opacity-55">
                Email / SMTP
              </div>
              <div className="mt-1 flex items-center gap-2 text-lg font-semibold">
                {diag.email?.verified ? (
                  <CheckCircleOutlined className="text-green-600" />
                ) : (
                  <WarningOutlined className="text-amber-500" />
                )}
                <span className="capitalize">
                  {diag.email?.provider ?? 'unconfigured'}
                </span>
              </div>
              <div className="mt-1 text-[11px] opacity-60">
                {diag.email?.verified
                  ? 'Verified & ready'
                  : diag.email?.configured
                    ? 'Configured (check SMTP)'
                    : 'Not configured'}
              </div>
            </Card>

            <Card size="small" className="border-border">
              <div className="text-[11px] uppercase tracking-wider opacity-55">
                Theme &amp; Locales
              </div>
              <div className="mt-1 text-lg font-semibold capitalize">
                {diag.activeTheme}
              </div>
              <div className="mt-1 text-[11px] opacity-60">
                {diag.localization
                  ? `${diag.localization.locales.map((l) => l.code.toUpperCase()).join(', ')} (default: ${diag.localization.defaultLocale.toUpperCase()})`
                  : 'Single locale'}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card
              size="small"
              className="border-border"
              title="Content Collections"
            >
              <Table
                rowKey="slug"
                size="small"
                pagination={false}
                dataSource={diag.counts.collections}
                columns={[
                  {
                    title: 'Collection',
                    dataIndex: 'label',
                    render: (v: string, rec: { slug: string }) => (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/collections/${rec.slug}`)}
                        className="font-medium text-primary hover:underline"
                      >
                        {v}
                      </button>
                    ),
                  },
                  {
                    title: 'Source',
                    dataIndex: 'dynamic',
                    width: 90,
                    render: (dyn: boolean) =>
                      dyn ? <Tag color="purple">Dynamic</Tag> : <Tag>Code</Tag>,
                  },
                  {
                    title: 'Records',
                    dataIndex: 'count',
                    width: 90,
                    align: 'right',
                    render: (c: number) => (
                      <Tag className="m-0 font-mono">{c}</Tag>
                    ),
                  },
                ]}
              />
            </Card>

            <Card size="small" className="border-border" title="System Modules">
              <Table
                rowKey="key"
                size="small"
                pagination={false}
                dataSource={Object.entries(diag.counts.system).map(
                  ([key, count]) => ({ key, count }),
                )}
                columns={[
                  {
                    title: 'Module',
                    dataIndex: 'key',
                    render: (k: string) => {
                      const route = SYSTEM_ROUTES[k];
                      return route ? (
                        <button
                          type="button"
                          onClick={() => onNavigate(route)}
                          className="font-mono text-xs text-primary hover:underline"
                        >
                          {k}
                        </button>
                      ) : (
                        <span className="font-mono text-xs opacity-75">{k}</span>
                      );
                    },
                  },
                  {
                    title: 'Records',
                    dataIndex: 'count',
                    width: 90,
                    align: 'right',
                    render: (c: number) => (
                      <Tag className="m-0 font-mono">{c}</Tag>
                    ),
                  },
                ]}
              />
            </Card>
          </div>

          <Card
            size="small"
            className="border-border"
            title={
              <span className="inline-flex items-center gap-2">
                <ApiOutlined />
                <span>Installed Plugins</span>
                <Tag className="m-0 font-mono">
                  {(diag.plugins ?? []).length}
                </Tag>
              </span>
            }
          >
            {(diag.plugins ?? []).length === 0 ? (
              <Typography.Text type="secondary" className="text-xs">
                No plugins registered. Add built-in or custom plugins via{' '}
                <code>plugins: [seoFieldsPlugin(), readingTimePlugin()]</code>{' '}
                in <code>defineConfig()</code>.
              </Typography.Text>
            ) : (
              <Table<RVCMSPluginSummary>
                rowKey="name"
                size="small"
                pagination={false}
                dataSource={diag.plugins ?? []}
                columns={[
                  {
                    title: 'Plugin',
                    dataIndex: 'name',
                    width: 220,
                    render: (name: string, rec) => (
                      <Space size={6} wrap>
                        <span className="font-mono text-xs font-semibold">
                          {name}
                        </span>
                        {rec.version && (
                          <Tag color="blue" className="m-0 font-mono text-[11px]">
                            v{rec.version}
                          </Tag>
                        )}
                      </Space>
                    ),
                  },
                  {
                    title: 'Description',
                    dataIndex: 'description',
                    render: (desc?: string) => (
                      <span className="text-xs opacity-80">
                        {desc || '—'}
                      </span>
                    ),
                  },
                  {
                    title: 'Mounted API Routes',
                    dataIndex: 'routes',
                    width: 320,
                    render: (
                      routes: RVCMSPluginSummary['routes'],
                      rec,
                    ) =>
                      routes.length === 0 ? (
                        <Typography.Text type="secondary" className="text-xs">
                          Schema / Lifecycle only
                        </Typography.Text>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {routes.map((r, idx) => (
                            <Tag
                              key={`${r.method}:${r.path}:${idx}`}
                              className="m-0 font-mono text-[11px]"
                              color={
                                r.requireAdmin
                                  ? 'red'
                                  : r.requireAuth
                                    ? 'gold'
                                    : 'green'
                              }
                            >
                              {r.method} /api/cms/plugins/{rec.name}
                              {r.path === '/' ? '' : r.path}
                            </Tag>
                          ))}
                        </div>
                      ),
                  },
                ]}
              />
            )}
          </Card>

          <Card
            size="small"
            className="border-border"
            title="Full Backup & Restore (JSON)"
          >
            <div className="space-y-4">
              <Alert
                type="info"
                showIcon
                title="Security note: Full backups include dynamic content types, collection documents, globals, custom roles, menus, forms, and redirects. Passwords, user accounts, active sessions, and API keys are never exported."
              />

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="application/json,.json"
                  className="text-xs"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setRestoreFile(file);
                    setRestoreResult(null);
                    if (file) {
                      void file.text().then((t) => setRestoreText(t));
                    } else {
                      setRestoreText('');
                    }
                  }}
                />
                <Button
                  icon={<EyeOutlined />}
                  loading={restoring}
                  disabled={!restoreFile}
                  onClick={() => void handleRestore(true)}
                >
                  Dry Run (Preview)
                </Button>
                <Popconfirm
                  title="Restore this backup snapshot?"
                  description="Missing content types, menus, forms, redirects, and documents will be created or updated."
                  okText="Restore Now"
                  onConfirm={() => void handleRestore(false)}
                >
                  <Button
                    type="primary"
                    icon={<UploadOutlined />}
                    loading={restoring}
                    disabled={!restoreFile}
                  >
                    Restore Snapshot
                  </Button>
                </Popconfirm>
              </div>

              {restoreResult && (
                <Alert
                  type={restoreResult.errors.length > 0 ? 'warning' : 'success'}
                  showIcon
                  title={
                    restoreResult.dryRun
                      ? 'Dry Run Preview (no changes saved)'
                      : 'Backup Restored'
                  }
                  description={
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap gap-1.5">
                        <Tag>CTs: +{restoreResult.contentTypesCreated}</Tag>
                        <Tag>Docs created: +{restoreResult.documentsCreated}</Tag>
                        <Tag>Docs updated: {restoreResult.documentsUpdated}</Tag>
                        <Tag>Globals: {restoreResult.globalsUpdated}</Tag>
                        <Tag>Roles: +{restoreResult.rolesRestored}</Tag>
                        <Tag>Menus: +{restoreResult.menusRestored}</Tag>
                        <Tag>Forms: +{restoreResult.formsRestored}</Tag>
                        <Tag>Redirects: +{restoreResult.redirectsRestored}</Tag>
                      </div>
                      {restoreResult.errors.length > 0 && (
                        <ul className="m-0 list-disc pl-4 text-red-600">
                          {restoreResult.errors.slice(0, 10).map((e, i) => (
                            <li key={i}>{e}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  }
                />
              )}
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
