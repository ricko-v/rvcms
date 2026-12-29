'use client';

import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import type { AuthUser, BaseDocument, UserRole } from '@rvcms/core';
import {
  App,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface UsersViewProps {
  api: RVCMSApiClient;
  currentUser: AuthUser;
  emailConfigured: boolean;
}

const DEFAULT_ROLE_OPTIONS = [
  { label: 'Admin', value: 'admin' },
  { label: 'Editor', value: 'editor' },
  { label: 'Viewer', value: 'viewer' },
];

export function UsersView({
  api,
  currentUser,
  emailConfigured,
}: UsersViewProps) {
  const { message } = App.useApp();
  const [users, setUsers] = useState<BaseDocument[]>([]);
  const [roleOptions, setRoleOptions] = useState(DEFAULT_ROLE_OPTIONS);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm<{
    name?: string;
    email: string;
    password: string;
    role: UserRole;
    sendInvite?: boolean;
  }>();

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const [res, rolesRes] = await Promise.all([
        api.listUsers(),
        api.listRoles().catch(() => null),
      ]);
      setUsers(res.docs);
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
        err instanceof Error ? err.message : 'Failed to load users',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreate = async (vals: {
    name?: string;
    email: string;
    password: string;
    role: UserRole;
    sendInvite?: boolean;
  }) => {
    setCreating(true);
    try {
      const res = await api.createUser(vals);
      form.resetFields();
      setCreateOpen(false);
      message.success(
        res.inviteSent
          ? 'User created & welcome email sent'
          : 'User created',
      );
      void loadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to create user',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (id: string, role: UserRole) => {
    try {
      await api.updateUser(id, { role });
      message.success('Role updated');
      void loadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to update role',
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteUser(id);
      message.success('User deleted');
      void loadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete user',
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Users
          </Typography.Title>
          <Typography.Text type="secondary">
            Manage administrator, editor, and viewer accounts.
          </Typography.Text>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setCreateOpen(true)}
        >
          New User
        </Button>
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={users}
        pagination={false}
        columns={[
          {
            title: 'Email',
            dataIndex: 'email',
            key: 'email',
            render: (v: unknown, record: BaseDocument) => (
              <div className="flex items-center gap-2">
                <span className="font-medium">{String(v ?? '')}</span>
                {record.id === currentUser.id && <Tag color="processing">You</Tag>}
              </div>
            ),
          },
          {
            title: 'Name',
            dataIndex: 'name',
            key: 'name',
            render: (v: unknown) => String(v ?? '—'),
          },
          {
            title: 'Role',
            dataIndex: 'role',
            key: 'role',
            width: 150,
            render: (v: unknown, record: BaseDocument) => (
              <Select
                size="small"
                value={String(v ?? 'editor')}
                options={roleOptions}
                disabled={record.id === currentUser.id}
                onChange={(role) => void handleRoleChange(record.id, role as UserRole)}
                className="w-36"
              />
            ),
          },
          {
            title: 'Created',
            dataIndex: 'createdAt',
            key: 'createdAt',
            render: (v: unknown) =>
              typeof v === 'string' ? new Date(v).toLocaleDateString() : '—',
          },
          {
            title: 'Action',
            key: 'action',
            width: 100,
            render: (_: unknown, record: BaseDocument) =>
              record.id === currentUser.id ? null : (
                <Popconfirm
                  title="Delete this user?"
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void handleDelete(record.id)}
                >
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              ),
          },
        ]}
      />

      <Modal
        open={createOpen}
        title="Create User"
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={creating}
        okText="Create User"
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ role: 'editor', sendInvite: emailConfigured }}
          onFinish={(vals) => void handleCreate(vals)}
        >
          <Form.Item name="name" label="Full Name">
            <Input placeholder="Jane Doe" />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: 'Email is required' },
              { type: 'email', message: 'Enter a valid email' },
            ]}
          >
            <Input placeholder="jane@example.com" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Initial Password"
            rules={[
              { required: true, message: 'Password is required' },
              { min: 8, message: 'Minimum 8 characters' },
            ]}
          >
            <Input.Password placeholder="At least 8 characters" />
          </Form.Item>
          <Form.Item name="role" label="Role" rules={[{ required: true }]}>
            <Select options={roleOptions} />
          </Form.Item>
          {emailConfigured && (
            <Form.Item name="sendInvite" valuePropName="checked" className="!mb-0">
              <Checkbox>Send welcome email via configured email adapter</Checkbox>
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
}
