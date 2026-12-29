'use client';

import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { BaseDocument } from '@rvcms/core';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';

export interface WebhooksViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
}

const EVENT_OPTIONS = [
  { label: 'Create', value: 'create' },
  { label: 'Update', value: 'update' },
  { label: 'Publish', value: 'publish' },
  { label: 'Delete', value: 'delete' },
  { label: 'Restore', value: 'restore' },
  { label: 'Global Update', value: 'global_update' },
];

function generateSecretHex(): string {
  const bytes = new Uint8Array(24);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface WebhookFormValues {
  name: string;
  url: string;
  secret?: string;
  active: boolean;
  events?: string[];
  collections?: string[];
}

export function WebhooksView({ api, schema }: WebhooksViewProps) {
  const { message } = App.useApp();
  const [hooks, setHooks] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [form] = Form.useForm<WebhookFormValues>();

  const collectionOptions = schema.collections
    .filter((c) => !c.system)
    .map((c) => ({
      label: c.pluralLabel ?? c.label ?? c.slug,
      value: c.slug,
    }));

  const loadHooks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listWebhooks();
      setHooks(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load webhooks',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadHooks();
  }, [loadHooks]);

  useEffect(() => {
    if (!modalOpen) return;
    if (editing) {
      form.setFieldsValue({
        name: String(editing.name ?? ''),
        url: String(editing.url ?? ''),
        secret: typeof editing.secret === 'string' ? editing.secret : '',
        active: Boolean(editing.active),
        events: Array.isArray(editing.events) ? editing.events.map(String) : [],
        collections: Array.isArray(editing.collections)
          ? editing.collections.map(String)
          : [],
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        active: true,
        events: ['publish', 'create', 'update', 'delete'],
      });
    }
  }, [modalOpen, editing, form]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (doc: BaseDocument) => {
    setEditing(doc);
    setModalOpen(true);
  };

  const handleSave = async (vals: WebhookFormValues) => {
    setSaving(true);
    try {
      const payload = {
        name: vals.name.trim(),
        url: vals.url.trim(),
        secret: vals.secret?.trim() || null,
        active: Boolean(vals.active),
        events: vals.events ?? [],
        collections: vals.collections ?? [],
      };
      if (editing) {
        await api.updateWebhook(editing.id, payload);
        message.success('Webhook updated');
      } else {
        await api.createWebhook(payload);
        message.success('Webhook created');
      }
      setModalOpen(false);
      void loadHooks();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save webhook',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (doc: BaseDocument, active: boolean) => {
    try {
      await api.updateWebhook(doc.id, { active });
      setHooks((prev) =>
        prev.map((h) => (h.id === doc.id ? { ...h, active } : h)),
      );
      message.success(active ? 'Webhook enabled' : 'Webhook paused');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await api.testWebhook(id);
      if (res.ok) {
        message.success(`Ping delivered (HTTP ${res.status ?? 200})`);
      } else {
        message.error(res.error ?? `Delivery failed (HTTP ${res.status ?? '?'})`);
      }
      void loadHooks();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteWebhook(id);
      message.success('Webhook deleted');
      void loadHooks();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Webhooks
          </Typography.Title>
          <Typography.Text type="secondary">
            Manage dynamic HMAC-SHA256 signed HTTP callbacks triggered by content events.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void loadHooks()}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New Webhook
          </Button>
        </Space>
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={hooks}
        scroll={{ x: 'max-content' }}
        pagination={false}
        columns={[
          {
            title: 'Name',
            dataIndex: 'name',
            key: 'name',
            render: (v: unknown) => <span className="font-medium">{String(v ?? '')}</span>,
          },
          {
            title: 'URL',
            dataIndex: 'url',
            key: 'url',
            ellipsis: true,
            render: (v: unknown) => (
              <span className="font-mono text-xs">{String(v ?? '')}</span>
            ),
          },
          {
            title: 'Events',
            dataIndex: 'events',
            key: 'events',
            render: (v: unknown) => {
              const list = Array.isArray(v) ? v.map(String) : [];
              if (list.length === 0) return <Tag>All events</Tag>;
              return (
                <Space size={4} wrap>
                  {list.map((ev) => (
                    <Tag key={ev} className="m-0 font-mono text-[11px]">
                      {ev}
                    </Tag>
                  ))}
                </Space>
              );
            },
          },
          {
            title: 'Active',
            dataIndex: 'active',
            key: 'active',
            width: 80,
            render: (v: unknown, record: BaseDocument) => (
              <Switch
                size="small"
                checked={Boolean(v)}
                onChange={(checked) => void handleToggleActive(record, checked)}
              />
            ),
          },
          {
            title: 'Last Delivery',
            key: 'lastDelivery',
            width: 190,
            render: (_: unknown, record: BaseDocument) => {
              const status =
                typeof record.lastStatus === 'number' ? record.lastStatus : null;
              const at =
                typeof record.lastTriggeredAt === 'string'
                  ? new Date(record.lastTriggeredAt).toLocaleString()
                  : null;
              if (!at && status === null) {
                return <span className="text-xs opacity-50">Never</span>;
              }
              return (
                <div className="space-y-0.5 text-xs">
                  {status !== null ? (
                    <Tag color={status >= 200 && status < 300 ? 'success' : 'error'}>
                      HTTP {status}
                    </Tag>
                  ) : (
                    <Tag color="error">
                      {typeof record.lastError === 'string'
                        ? record.lastError
                        : 'Error'}
                    </Tag>
                  )}
                  {at && <div className="opacity-60">{at}</div>}
                </div>
              );
            },
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 160,
            fixed: 'right',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={4}>
                <Button
                  size="small"
                  icon={<ThunderboltOutlined />}
                  loading={testingId === record.id}
                  onClick={() => void handleTest(record.id)}
                >
                  Test
                </Button>
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  onClick={() => openEdit(record)}
                />
                <Popconfirm
                  title="Delete this webhook?"
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void handleDelete(record.id)}
                >
                  <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Webhook' : 'Create Webhook'}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saving}
        okText={editing ? 'Save Changes' : 'Create Webhook'}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(vals) => void handleSave(vals)}
        >
          <Form.Item
            name="name"
            label="Name"
            rules={[{ required: true, message: 'Enter a webhook name' }]}
          >
            <Input placeholder="Deploy Hook" />
          </Form.Item>
          <Form.Item
            name="url"
            label="Endpoint URL"
            rules={[{ required: true, message: 'Enter target URL' }]}
          >
            <Input placeholder="https://example.com/api/webhook" />
          </Form.Item>
          <Form.Item label="Signing Secret (HMAC-SHA256)">
            <Space.Compact className="w-full">
              <Form.Item name="secret" noStyle>
                <Input
                  placeholder="Optional secret for X-RVCMS-Signature"
                  className="font-mono text-xs"
                />
              </Form.Item>
              <Button
                onClick={() => form.setFieldValue('secret', generateSecretHex())}
              >
                Generate
              </Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="events" label="Events (empty = all)">
            <Select mode="multiple" options={EVENT_OPTIONS} allowClear />
          </Form.Item>
          <Form.Item name="collections" label="Collections (empty = all)">
            <Select mode="multiple" options={collectionOptions} allowClear />
          </Form.Item>
          <Form.Item name="active" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
