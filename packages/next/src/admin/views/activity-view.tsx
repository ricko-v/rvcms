'use client';

import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { BaseDocument, WhereClause } from '@rvcms/core';
import { App, Button, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';

export interface ActivityViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  onNavigate: (path: string) => void;
}

const ACTION_OPTIONS = [
  { label: 'Create', value: 'create' },
  { label: 'Update', value: 'update' },
  { label: 'Publish', value: 'publish' },
  { label: 'Delete', value: 'delete' },
  { label: 'Restore', value: 'restore' },
  { label: 'Restore Revision', value: 'restore_revision' },
  { label: 'Import', value: 'import' },
  { label: 'Login', value: 'login' },
  { label: 'Setup', value: 'setup' },
  { label: 'Password Reset', value: 'password_reset' },
  { label: 'Password Change', value: 'password_change' },
  { label: 'Global Update', value: 'global_update' },
  { label: 'Theme Change', value: 'theme_change' },
  { label: 'API Key Created', value: 'api_key_create' },
  { label: 'API Key Revoked', value: 'api_key_revoke' },
];

const ACTION_COLORS: Record<string, string> = {
  create: 'green',
  update: 'blue',
  publish: 'cyan',
  delete: 'red',
  restore: 'gold',
  restore_revision: 'gold',
  import: 'cyan',
  login: 'purple',
  setup: 'geekblue',
  password_reset: 'orange',
  password_change: 'orange',
  global_update: 'blue',
  theme_change: 'magenta',
  api_key_create: 'green',
  api_key_revoke: 'red',
};

export function ActivityView({ api, schema, onNavigate }: ActivityViewProps) {
  const { message } = App.useApp();
  const [logs, setLogs] = useState<BaseDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  const userCollectionSlugs = new Set(
    schema.collections.filter((c) => !c.system).map((c) => c.slug),
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const where: WhereClause | undefined = actionFilter
        ? { action: { equals: actionFilter } }
        : undefined;
      const res = await api.listActivity({
        page,
        limit,
        sort: '-createdAt',
        search: search || undefined,
        where,
      });
      setLogs(res.docs);
      setTotal(res.totalDocs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load activity logs',
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, api, limit, message, page, search]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Activity Log
          </Typography.Title>
          <Typography.Text type="secondary">
            Audit trail of content changes, authentication, and admin actions.
          </Typography.Text>
        </div>
        <Button
          icon={<ReloadOutlined />}
          onClick={() => void loadLogs()}
          loading={loading}
        >
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search resource, actor, or action..."
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
          className="max-w-xs"
        />
        <Select
          allowClear
          placeholder="Filter by action"
          options={ACTION_OPTIONS}
          value={actionFilter}
          onChange={(next) => {
            setPage(1);
            setActionFilter(next);
          }}
          className="min-w-[180px]"
        />
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={logs}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          showTotal: (t) => `${t} event(s)`,
        }}
        onChange={(pagination) => {
          setPage(pagination.current ?? 1);
          setLimit(pagination.pageSize ?? 25);
        }}
        columns={[
          {
            title: 'Action',
            dataIndex: 'action',
            key: 'action',
            width: 150,
            render: (val: unknown) => {
              const action = String(val ?? '');
              return (
                <Tag color={ACTION_COLORS[action] ?? 'default'} className="font-mono text-[11px]">
                  {action}
                </Tag>
              );
            },
          },
          {
            title: 'Resource',
            key: 'resource',
            render: (_: unknown, record: BaseDocument) => {
              const resource = String(record.resource ?? '');
              const resourceId =
                typeof record.resourceId === 'string' ? record.resourceId : null;
              const action = String(record.action ?? '');
              const canLink =
                resourceId &&
                userCollectionSlugs.has(resource) &&
                action !== 'delete';
              return (
                <Space size={6}>
                  <span className="font-medium">{resource}</span>
                  {resourceId &&
                    (canLink ? (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/collections/${resource}/${resourceId}`)
                        }
                        className="font-mono text-xs text-primary hover:underline"
                      >
                        {resourceId.slice(0, 8)}...
                      </button>
                    ) : (
                      <span className="font-mono text-xs opacity-60">
                        {resourceId.slice(0, 8)}...
                      </span>
                    ))}
                </Space>
              );
            },
          },
          {
            title: 'Actor',
            key: 'actor',
            render: (_: unknown, record: BaseDocument) => {
              const email =
                typeof record.actorEmail === 'string'
                  ? record.actorEmail
                  : 'system';
              const role =
                typeof record.actorRole === 'string' ? record.actorRole : null;
              return (
                <Space size={6}>
                  <span>{email}</span>
                  {role && (
                    <Tag className="text-[10px] uppercase">{role}</Tag>
                  )}
                </Space>
              );
            },
          },
          {
            title: 'Details',
            dataIndex: 'details',
            key: 'details',
            ellipsis: true,
            render: (val: unknown) => {
              if (!val || typeof val !== 'object') return '—';
              return (
                <span className="font-mono text-xs opacity-70">
                  {JSON.stringify(val)}
                </span>
              );
            },
          },
          {
            title: 'Time',
            dataIndex: 'createdAt',
            key: 'createdAt',
            width: 190,
            render: (val: unknown) =>
              typeof val === 'string' ? new Date(val).toLocaleString() : '—',
          },
        ]}
      />
    </div>
  );
}
