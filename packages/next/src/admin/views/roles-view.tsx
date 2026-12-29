'use client';

import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type {
  BaseDocument,
  RoleCollectionPermission,
  RoleGlobalPermission,
  RolePermissions,
  SystemPermissionKey,
} from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Input,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';

export interface RolesViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
}

const SYSTEM_PERM_LABELS: Array<{ key: SystemPermissionKey; label: string }> = [
  { key: 'media', label: 'Media Library (Upload/Delete)' },
  { key: 'users', label: 'Users Management' },
  { key: 'roles', label: 'Roles & Permissions' },
  { key: 'menus', label: 'Dynamic Menus' },
  { key: 'forms', label: 'Forms & Submissions' },
  { key: 'redirects', label: 'URL Redirects' },
  { key: 'content_types', label: 'Content-Type Builder' },
  { key: 'system', label: 'System & Backup' },
  { key: 'activity', label: 'Activity Log' },
  { key: 'api_keys', label: 'API Keys' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'email', label: 'Email / SMTP' },
  { key: 'theme', label: 'Theme Switcher' },
];

function emptyPermissions(): RolePermissions {
  return {
    collections: {},
    globals: {},
    system: {},
  };
}

function summarizePermissions(doc: BaseDocument): string {
  if (doc.slug === 'admin') return 'Full Super-Admin access';
  const perms =
    doc.permissions && typeof doc.permissions === 'object'
      ? (doc.permissions as RolePermissions)
      : {};
  const colCount = Object.values(perms.collections ?? {}).reduce(
    (acc, c) =>
      acc +
      (c.read ? 1 : 0) +
      (c.create ? 1 : 0) +
      (c.update ? 1 : 0) +
      (c.delete ? 1 : 0),
    0,
  );
  const sysCount = Object.values(perms.system ?? {}).filter(Boolean).length;
  return `${colCount} collection perm(s) · ${sysCount} system perm(s)`;
}

export function RolesView({ api, schema }: RolesViewProps) {
  const { message } = App.useApp();
  const [roles, setRoles] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState<RolePermissions>(
    emptyPermissions(),
  );
  const [saving, setSaving] = useState(false);

  const userCollections = schema.collections.filter((c) => !c.system);

  const loadRoles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listRoles();
      setRoles(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load roles',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setPermissions(emptyPermissions());
    setDrawerOpen(true);
  };

  const openEdit = (doc: BaseDocument) => {
    setEditing(doc);
    setName(String(doc.name ?? ''));
    setSlug(String(doc.slug ?? ''));
    setSlugTouched(true);
    setDescription(typeof doc.description === 'string' ? doc.description : '');
    const rawPerms =
      doc.permissions && typeof doc.permissions === 'object'
        ? (doc.permissions as RolePermissions)
        : emptyPermissions();
    setPermissions({
      collections: { ...(rawPerms.collections ?? {}) },
      globals: { ...(rawPerms.globals ?? {}) },
      system: { ...(rawPerms.system ?? {}) },
    });
    setDrawerOpen(true);
  };

  const setColPerm = (
    colSlug: string,
    op: keyof RoleCollectionPermission,
    checked: boolean,
  ) => {
    setPermissions((prev) => ({
      ...prev,
      collections: {
        ...(prev.collections ?? {}),
        [colSlug]: {
          ...(prev.collections?.[colSlug] ?? {}),
          [op]: checked,
        },
      },
    }));
  };

  const setGlobalPerm = (
    globalSlug: string,
    op: keyof RoleGlobalPermission,
    checked: boolean,
  ) => {
    setPermissions((prev) => ({
      ...prev,
      globals: {
        ...(prev.globals ?? {}),
        [globalSlug]: {
          ...(prev.globals?.[globalSlug] ?? {}),
          [op]: checked,
        },
      },
    }));
  };

  const setSysPerm = (key: SystemPermissionKey, checked: boolean) => {
    setPermissions((prev) => ({
      ...prev,
      system: {
        ...(prev.system ?? {}),
        [key]: checked,
      },
    }));
  };

  const handleSave = async () => {
    if (!name.trim() || !slug.trim()) {
      message.warning('Role name and slug are required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || null,
        permissions,
      };
      if (editing) {
        await api.updateRole(editing.id, payload);
        message.success('Role updated');
      } else {
        await api.createRole(payload);
        message.success('Role created');
      }
      setDrawerOpen(false);
      void loadRoles();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save role',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteRole(id);
      message.success('Role deleted');
      void loadRoles();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete role',
      );
    }
  };

  const isAdminRole = editing?.slug === 'admin';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Roles &amp; Permissions
          </Typography.Title>
          <Typography.Text type="secondary">
            Create custom roles and configure granular access across collections, globals, and system modules.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void loadRoles()}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New Role
          </Button>
        </Space>
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={roles}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Role',
            key: 'name',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={8}>
                <SafetyCertificateOutlined className="text-primary" />
                <span className="font-medium">{String(record.name ?? '')}</span>
                {Boolean(record.isSystem) && (
                  <Tag color="blue" className="text-[10px]">
                    System
                  </Tag>
                )}
              </Space>
            ),
          },
          {
            title: 'Slug',
            dataIndex: 'slug',
            key: 'slug',
            render: (v: unknown) => (
              <span className="font-mono text-xs">{String(v ?? '')}</span>
            ),
          },
          {
            title: 'Permissions Summary',
            key: 'summary',
            render: (_: unknown, record: BaseDocument) => (
              <span className="text-xs opacity-75">
                {summarizePermissions(record)}
              </span>
            ),
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 120,
            fixed: 'right',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={4}>
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  onClick={() => openEdit(record)}
                />
                {!record.isSystem && record.slug !== 'admin' && (
                  <Popconfirm
                    title="Delete this custom role?"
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
            ),
          },
        ]}
      />

      <Drawer
        open={drawerOpen}
        size="large"
        title={editing ? `Edit Role: ${String(editing.name ?? '')}` : 'New Role'}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button
            type="primary"
            loading={saving}
            disabled={isAdminRole}
            onClick={() => void handleSave()}
          >
            Save Role
          </Button>
        }
      >
        <div className="space-y-6">
          {isAdminRole && (
            <Alert
              type="info"
              title="Super-Admin role always retains full access to prevent accidental lockout."
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Role Name</label>
              <Input
                disabled={isAdminRole}
                value={name}
                placeholder="Content Author"
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (!editing && !slugTouched) {
                    setSlug(slugify(val));
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Slug</label>
              <Input
                disabled={Boolean(editing?.isSystem) || isAdminRole}
                value={slug}
                placeholder="content-author"
                className="font-mono text-xs"
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Description</label>
            <Input.TextArea
              rows={2}
              disabled={isAdminRole}
              value={description}
              placeholder="Optional description of this role's responsibilities"
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Typography.Title level={5} className="!mb-0">
              Collections Matrix
            </Typography.Title>
            <Table
              rowKey="slug"
              size="small"
              pagination={false}
              dataSource={userCollections}
              columns={[
                {
                  title: 'Collection',
                  dataIndex: 'slug',
                  render: (_: unknown, col) =>
                    col.pluralLabel ?? col.label ?? col.slug,
                },
                ...(['read', 'create', 'update', 'delete'] as const).map(
                  (op) => ({
                    title: op.charAt(0).toUpperCase() + op.slice(1),
                    key: op,
                    width: 85,
                    align: 'center' as const,
                    render: (_: unknown, col: { slug: string }) => (
                      <Checkbox
                        disabled={isAdminRole}
                        checked={
                          isAdminRole ||
                          Boolean(permissions.collections?.[col.slug]?.[op])
                        }
                        onChange={(e) =>
                          setColPerm(col.slug, op, e.target.checked)
                        }
                      />
                    ),
                  }),
                ),
              ]}
            />
          </div>

          {schema.globals.length > 0 && (
            <div className="space-y-2">
              <Typography.Title level={5} className="!mb-0">
                Globals Matrix
              </Typography.Title>
              <Table
                rowKey="slug"
                size="small"
                pagination={false}
                dataSource={schema.globals}
                columns={[
                  {
                    title: 'Global',
                    dataIndex: 'slug',
                    render: (_: unknown, g) => g.label ?? g.slug,
                  },
                  ...(['read', 'update'] as const).map((op) => ({
                    title: op.charAt(0).toUpperCase() + op.slice(1),
                    key: op,
                    width: 100,
                    align: 'center' as const,
                    render: (_: unknown, g: { slug: string }) => (
                      <Checkbox
                        disabled={isAdminRole}
                        checked={
                          isAdminRole ||
                          Boolean(permissions.globals?.[g.slug]?.[op])
                        }
                        onChange={(e) =>
                          setGlobalPerm(g.slug, op, e.target.checked)
                        }
                      />
                    ),
                  })),
                ]}
              />
            </div>
          )}

          <div className="space-y-2">
            <Typography.Title level={5} className="!mb-0">
              System Features
            </Typography.Title>
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-canvas/40 p-3 sm:grid-cols-2">
              {SYSTEM_PERM_LABELS.map((item) => (
                <Checkbox
                  key={item.key}
                  disabled={isAdminRole}
                  checked={isAdminRole || Boolean(permissions.system?.[item.key])}
                  onChange={(e) => setSysPerm(item.key, e.target.checked)}
                >
                  {item.label}
                </Checkbox>
              ))}
            </div>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
