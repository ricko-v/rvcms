'use client';

import {
  ApiOutlined,
  CodeOutlined,
  CopyOutlined,
  PlusOutlined,
  StopOutlined,
} from '@ant-design/icons';
import type { BaseDocument, UserRole } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface ApiKeysViewProps {
  api: RVCMSApiClient;
  onNavigate?: (path: string) => void;
}

export function ApiKeysView({ api, onNavigate }: ApiKeysViewProps) {
  const { message } = App.useApp();
  const [keys, setKeys] = useState<BaseDocument[]>([]);
  const [roleOptions, setRoleOptions] = useState<
    Array<{ label: string; value: string }>
  >([
    { label: 'Viewer (Read-only)', value: 'viewer' },
    { label: 'Editor (Read & Write content)', value: 'editor' },
    { label: 'Admin (Full access)', value: 'admin' },
  ]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [form] = Form.useForm<{ name: string; role: UserRole }>();

  const loadKeys = useCallback(async () => {
    setLoading(true);
    try {
      const [res, rolesRes] = await Promise.all([
        api.listApiKeys(),
        api.listRoles().catch(() => null),
      ]);
      setKeys(res.docs);
      if (rolesRes && rolesRes.docs.length > 0) {
        setRoleOptions(
          rolesRes.docs.map((r) => ({
            label: String(r.name ?? r.slug),
            value: String(r.slug),
          })),
        );
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load API keys',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCreate = async (vals: { name: string; role: UserRole }) => {
    setCreating(true);
    try {
      const res = await api.createApiKey(vals);
      setCreatedRawKey(res.rawKey);
      form.resetFields();
      setCreateOpen(false);
      message.success('API key created');
      void loadKeys();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to create API key',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await api.revokeApiKey(id);
      message.success('API key revoked');
      void loadKeys();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to revoke API key',
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            API Keys
          </Typography.Title>
          <Typography.Text type="secondary">
            Issue scoped tokens for headless frontends and external scripts.
          </Typography.Text>
        </div>
        <Space wrap>
          {onNavigate && (
            <Button
              icon={<CodeOutlined />}
              onClick={() => onNavigate('/api-docs')}
            >
              API Explorer
            </Button>
          )}
          <Button
            icon={<ApiOutlined />}
            href={`${api.basePath}/openapi.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenAPI 3.1 Spec
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setCreateOpen(true)}
          >
            New API Key
          </Button>
        </Space>
      </div>

      {createdRawKey && (
        <Alert
          type="success"
          closable
          onClose={() => setCreatedRawKey(null)}
          title="Copy your new API key now — it will not be shown again."
          description={
            <Space.Compact className="mt-2 w-full max-w-xl">
              <Input readOnly value={createdRawKey} className="font-mono text-xs" />
              <Button
                icon={<CopyOutlined />}
                onClick={() => {
                  void navigator.clipboard.writeText(createdRawKey);
                  message.success('Copied API key');
                }}
              >
                Copy
              </Button>
            </Space.Compact>
          }
        />
      )}

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={keys}
        pagination={false}
        columns={[
          { title: 'Name', dataIndex: 'name', key: 'name' },
          {
            title: 'Prefix',
            dataIndex: 'prefix',
            key: 'prefix',
            render: (v: unknown) => (
              <span className="font-mono text-xs">{String(v ?? '')}...</span>
            ),
          },
          {
            title: 'Role',
            dataIndex: 'role',
            key: 'role',
            render: (v: unknown) => (
              <Tag color="blue" className="uppercase">
                {String(v ?? '')}
              </Tag>
            ),
          },
          {
            title: 'Status',
            dataIndex: 'revokedAt',
            key: 'revokedAt',
            render: (v: unknown) =>
              v ? (
                <Tag color="error">Revoked</Tag>
              ) : (
                <Tag color="success">Active</Tag>
              ),
          },
          {
            title: 'Action',
            key: 'action',
            width: 120,
            render: (_: unknown, record: BaseDocument) =>
              record.revokedAt ? null : (
                <Popconfirm
                  title="Revoke this API key?"
                  okText="Revoke"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void handleRevoke(record.id)}
                >
                  <Button size="small" danger icon={<StopOutlined />}>
                    Revoke
                  </Button>
                </Popconfirm>
              ),
          },
        ]}
      />

      <Modal
        open={createOpen}
        title="Create API Key"
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={creating}
        okText="Generate Key"
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ role: 'viewer' }}
          onFinish={(vals) => void handleCreate(vals)}
        >
          <Form.Item
            name="name"
            label="Key Name"
            rules={[{ required: true, message: 'Enter a descriptive name' }]}
          >
            <Input placeholder="Production Frontend" />
          </Form.Item>
          <Form.Item name="role" label="Role" rules={[{ required: true }]}>
            <Select options={roleOptions} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
