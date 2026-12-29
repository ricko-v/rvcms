'use client';

import {
  ArrowRightOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import type { BaseDocument, ResolvedRedirect } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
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
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface RedirectsViewProps {
  api: RVCMSApiClient;
}

interface RedirectFormValues {
  fromPath: string;
  toUrl: string;
  statusCode: '301' | '302';
  active: boolean;
  note?: string;
}

export function RedirectsView({ api }: RedirectsViewProps) {
  const { message } = App.useApp();
  const [redirects, setRedirects] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<RedirectFormValues>();

  // Tester state
  const [testPath, setTestPath] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ResolvedRedirect | null>(null);

  const loadRedirects = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listRedirects({
        limit: 100,
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setRedirects(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load redirects',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message, search]);

  useEffect(() => {
    void loadRedirects();
  }, [loadRedirects]);

  useEffect(() => {
    if (!modalOpen) return;
    if (editing) {
      form.setFieldsValue({
        fromPath: String(editing.fromPath ?? ''),
        toUrl: String(editing.toUrl ?? ''),
        statusCode: String(editing.statusCode) === '302' ? '302' : '301',
        active: Boolean(editing.active),
        note: typeof editing.note === 'string' ? editing.note : '',
      });
    } else {
      form.setFieldsValue({
        fromPath: '',
        toUrl: '',
        statusCode: '301',
        active: true,
        note: '',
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

  const handleSave = async (vals: RedirectFormValues) => {
    setSaving(true);
    try {
      const payload = {
        fromPath: vals.fromPath.trim(),
        toUrl: vals.toUrl.trim(),
        statusCode: vals.statusCode,
        active: Boolean(vals.active),
        note: vals.note?.trim() || null,
      };
      if (editing) {
        await api.updateRedirect(editing.id, payload);
        message.success('Redirect updated');
      } else {
        await api.createRedirect(payload);
        message.success('Redirect created');
      }
      setModalOpen(false);
      await loadRedirects();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save redirect',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (doc: BaseDocument, nextActive: boolean) => {
    try {
      await api.updateRedirect(doc.id, { active: nextActive });
      setRedirects((prev) =>
        prev.map((r) => (r.id === doc.id ? { ...r, active: nextActive } : r)),
      );
      message.success(nextActive ? 'Redirect enabled' : 'Redirect paused');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteRedirect(id);
      message.success('Redirect deleted');
      await loadRedirects();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete redirect',
      );
    }
  };

  const handleTest = async () => {
    if (!testPath.trim()) {
      message.warning('Enter a path to test (e.g. /old-post)');
      return;
    }
    setTesting(true);
    try {
      const res = await api.resolveRedirect(testPath.trim(), false);
      setTestResult(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            URL Redirects
          </Typography.Title>
          <Typography.Text type="secondary">
            Manage SEO-safe 301/302 redirects with loop protection and hit tracking via{' '}
            <span className="font-mono text-xs">{api.basePath}/redirects/resolve</span>.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void loadRedirects()}
          >
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New Redirect
          </Button>
        </Space>
      </div>

      <Card size="small" className="border-border" title="Live Redirect Tester">
        <div className="space-y-3">
          <Space.Compact className="w-full max-w-xl">
            <Input
              prefix={<SwapOutlined className="opacity-50" />}
              placeholder="/old-blog-post"
              className="font-mono text-xs"
              value={testPath}
              onChange={(e) => setTestPath(e.target.value)}
              onPressEnter={() => void handleTest()}
            />
            <Button
              type="primary"
              loading={testing}
              onClick={() => void handleTest()}
            >
              Test
            </Button>
          </Space.Compact>
          {testResult &&
            (testResult.matched ? (
              <Alert
                type="success"
                showIcon
                title={
                  <Space size={6} wrap>
                    <Tag
                      color={testResult.statusCode === 301 ? 'green' : 'orange'}
                      className="m-0 font-mono"
                    >
                      {testResult.statusCode}
                    </Tag>
                    <span className="font-mono text-xs">
                      {testResult.fromPath}
                    </span>
                    <ArrowRightOutlined className="text-xs opacity-60" />
                    <span className="font-mono text-xs font-semibold">
                      {testResult.toUrl}
                    </span>
                  </Space>
                }
              />
            ) : (
              <Alert
                type="warning"
                showIcon
                title="No active redirect matched this path."
              />
            ))}
        </div>
      </Card>

      <Input
        allowClear
        prefix={<SearchOutlined className="opacity-50" />}
        placeholder="Search redirects by path, destination, or note..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={redirects}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No redirects configured yet."
            />
          ),
        }}
        columns={[
          {
            title: 'From Path',
            dataIndex: 'fromPath',
            key: 'fromPath',
            render: (v: unknown) => (
              <span className="font-mono text-xs font-medium">
                {String(v ?? '')}
              </span>
            ),
          },
          {
            title: 'To URL',
            dataIndex: 'toUrl',
            key: 'toUrl',
            render: (v: unknown) => (
              <span className="font-mono text-xs text-primary">
                {String(v ?? '')}
              </span>
            ),
          },
          {
            title: 'Code',
            dataIndex: 'statusCode',
            key: 'statusCode',
            width: 130,
            render: (v: unknown) =>
              String(v) === '302' ? (
                <Tag color="orange" className="font-mono">
                  302 Temp
                </Tag>
              ) : (
                <Tag color="green" className="font-mono">
                  301 Perm
                </Tag>
              ),
          },
          {
            title: 'Hits',
            dataIndex: 'hitCount',
            key: 'hitCount',
            width: 90,
            render: (v: unknown) => (
              <Tag className="font-mono">{Number(v ?? 0)}</Tag>
            ),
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
            title: 'Note',
            dataIndex: 'note',
            key: 'note',
            render: (v: unknown) => (
              <span className="text-xs opacity-70">{String(v ?? '—')}</span>
            ),
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 100,
            fixed: 'right',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={4}>
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  onClick={() => openEdit(record)}
                />
                <Popconfirm
                  title="Delete this redirect?"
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
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={modalOpen}
        destroyOnHidden
        title={editing ? 'Edit Redirect' : 'New Redirect'}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saving}
        okText={editing ? 'Save Changes' : 'Create Redirect'}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(vals) => void handleSave(vals)}
        >
          <Form.Item
            name="fromPath"
            label="From Path"
            rules={[{ required: true, message: 'Enter source path' }]}
            extra="Automatically normalized (leading slash, no trailing slash)."
          >
            <Input placeholder="/old-slug" className="font-mono text-xs" />
          </Form.Item>
          <Form.Item
            name="toUrl"
            label="To URL"
            rules={[{ required: true, message: 'Enter destination URL or path' }]}
          >
            <Input
              placeholder="/posts/new-slug or https://example.com"
              className="font-mono text-xs"
            />
          </Form.Item>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Form.Item name="statusCode" label="Status Code">
              <Select
                options={[
                  { label: '301 Permanent (SEO)', value: '301' },
                  { label: '302 Temporary', value: '302' },
                ]}
              />
            </Form.Item>
            <Form.Item name="active" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          <Form.Item name="note" label="Note (optional)">
            <Input placeholder="Slug renamed during v2 migration" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
