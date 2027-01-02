'use client';

import {
  ApiOutlined,
  AppstoreOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CloudServerOutlined,
  CopyOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  FolderOutlined,
  FormOutlined,
  GlobalOutlined,
  HistoryOutlined,
  HolderOutlined,
  KeyOutlined,
  LinkOutlined,
  MailOutlined,
  MenuOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  SwapOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type {
  BaseDocument,
  MenuAccessVisibility,
  MenuItemNode,
  MenuItemType,
  MenuLocation,
  RolePermissions,
  SystemPermissionKey,
} from '@rvcms/core';
import {
  App,
  Button,
  Card,
  Checkbox,
  Drawer,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAdminUiPrefs } from '../lib/admin-ui-prefs.js';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';

export interface MenusViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  onMenusChanged?: () => void;
}

const ITEM_TYPE_OPTIONS: Array<{ label: string; value: MenuItemType }> = [
  { label: 'Group Header', value: 'group' },
  { label: 'Collection', value: 'collection' },
  { label: 'Global', value: 'global' },
  { label: 'System Page', value: 'system' },
  { label: 'Custom URL', value: 'custom' },
];

const VISIBILITY_OPTIONS: Array<{ label: string; value: MenuAccessVisibility }> = [
  { label: 'Public (Anyone)', value: 'public' },
  { label: 'Authenticated Users', value: 'authenticated' },
  { label: 'Specific Roles', value: 'roles' },
];

const ICON_OPTIONS = [
  'dashboard',
  'file',
  'folder',
  'setting',
  'media',
  'team',
  'shield',
  'menu',
  'history',
  'key',
  'api',
  'form',
  'swap',
  'database',
  'server',
  'webhook',
  'mail',
  'globe',
  'link',
  'appstore',
].map((name) => ({ label: name, value: name }));

const SYSTEM_TARGET_OPTIONS = [
  { label: 'Dashboard (/)', value: '/' },
  { label: 'Media Library (/media)', value: '/media' },
  { label: 'Users (/users)', value: '/users' },
  { label: 'Roles & Permissions (/roles)', value: '/roles' },
  { label: 'Menus (/menus)', value: '/menus' },
  { label: 'Activity Log (/activity)', value: '/activity' },
  { label: 'API Keys (/api-keys)', value: '/api-keys' },
  { label: 'API Explorer (/api-docs)', value: '/api-docs' },
  { label: 'Forms (/forms)', value: '/forms' },
  { label: 'Redirects (/redirects)', value: '/redirects' },
  { label: 'Content Types (/content-types)', value: '/content-types' },
  { label: 'System & Backup (/system)', value: '/system' },
  { label: 'Webhooks (/webhooks)', value: '/webhooks' },
  { label: 'Email / SMTP (/email)', value: '/email' },
];

const SYSTEM_MENU_PERMISSION_MAP: Record<string, SystemPermissionKey> = {
  '/media': 'media',
  '/users': 'users',
  '/roles': 'roles',
  '/menus': 'menus',
  '/activity': 'activity',
  '/api-keys': 'api_keys',
  '/api-docs': 'api_keys',
  '/forms': 'forms',
  '/redirects': 'redirects',
  '/content-types': 'content_types',
  '/system': 'system',
  '/webhooks': 'webhooks',
  '/email': 'email',
};

function renderPreviewIcon(name?: string): ReactNode {
  switch (name) {
    case 'dashboard':
      return <DashboardOutlined />;
    case 'file':
      return <FileTextOutlined />;
    case 'folder':
      return <FolderOutlined />;
    case 'setting':
      return <SettingOutlined />;
    case 'media':
      return <PictureOutlined />;
    case 'team':
      return <TeamOutlined />;
    case 'shield':
      return <SafetyCertificateOutlined />;
    case 'menu':
      return <MenuOutlined />;
    case 'history':
      return <HistoryOutlined />;
    case 'key':
      return <KeyOutlined />;
    case 'api':
      return <ApiOutlined />;
    case 'form':
      return <FormOutlined />;
    case 'swap':
      return <SwapOutlined />;
    case 'database':
      return <DatabaseOutlined />;
    case 'server':
      return <CloudServerOutlined />;
    case 'webhook':
      return <ThunderboltOutlined />;
    case 'mail':
      return <MailOutlined />;
    case 'globe':
      return <GlobalOutlined />;
    case 'link':
      return <LinkOutlined />;
    case 'appstore':
      return <AppstoreOutlined />;
    default:
      return null;
  }
}

function filterPreviewItems(
  items: MenuItemNode[],
  location: MenuLocation,
  previewRoleSlug: string,
  rolePermissions: RolePermissions | null,
): MenuItemNode[] {
  const isPublic = previewRoleSlug === '__public__';
  const isAdmin = previewRoleSlug === 'admin';
  const sorted = [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const out: MenuItemNode[] = [];

  for (const item of sorted) {
    const visibility =
      item.visibility ?? (location === 'admin' ? 'authenticated' : 'public');
    if (visibility === 'authenticated' && isPublic) continue;
    if (visibility === 'roles') {
      if (isPublic) continue;
      const allowed = Array.isArray(item.roles) ? item.roles : [];
      if (!isAdmin && !allowed.includes(previewRoleSlug)) continue;
    }

    if (location === 'admin' && !isPublic && !isAdmin) {
      if (item.type === 'collection' && item.target) {
        const flag = rolePermissions?.collections?.[item.target]?.read;
        if (flag === false) continue;
      } else if (item.type === 'global' && item.target) {
        const flag = rolePermissions?.globals?.[item.target]?.read;
        if (flag === false) continue;
      } else if (
        item.type === 'system' &&
        item.target &&
        item.target !== '/'
      ) {
        const sysKey = SYSTEM_MENU_PERMISSION_MAP[item.target];
        if (sysKey) {
          const allowed =
            typeof rolePermissions?.system?.[sysKey] === 'boolean'
              ? rolePermissions.system[sysKey]
              : sysKey === 'media'
                ? previewRoleSlug === 'editor'
                : false;
          if (!allowed) continue;
        }
      }
    }

    if (item.type === 'group') {
      const children = filterPreviewItems(
        Array.isArray(item.children) ? item.children : [],
        location,
        previewRoleSlug,
        rolePermissions,
      );
      if (children.length === 0) continue;
      out.push({ ...item, children });
    } else if (Array.isArray(item.children) && item.children.length > 0) {
      const children = filterPreviewItems(
        item.children,
        location,
        previewRoleSlug,
        rolePermissions,
      );
      out.push({ ...item, children });
    } else {
      out.push(item);
    }
  }

  return out;
}

function cloneMenuItemsWithNewIds(items: MenuItemNode[]): MenuItemNode[] {
  return items.map((item) => ({
    ...item,
    id: makeId(),
    children: item.children ? cloneMenuItemsWithNewIds(item.children) : undefined,
  }));
}

function makeId(): string {
  return `mi_${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptyItem(location: MenuLocation, type: MenuItemType = 'custom'): MenuItemNode {
  return {
    id: makeId(),
    label: type === 'group' ? 'New Group' : 'New Link',
    type,
    target: type === 'system' ? '/' : type === 'custom' ? '/' : undefined,
    icon: type === 'group' ? 'folder' : type === 'collection' ? 'file' : 'link',
    visibility: location === 'admin' ? 'authenticated' : 'public',
    roles: [],
    children: type === 'group' ? [] : undefined,
  };
}

function normalizeOrders(items: MenuItemNode[]): MenuItemNode[] {
  return items.map((item, idx) => ({
    ...item,
    order: idx,
    children: item.children ? normalizeOrders(item.children) : undefined,
  }));
}

export function MenusView({ api, schema, onMenusChanged }: MenusViewProps) {
  const { message } = App.useApp();
  const { isDeveloperMode, t } = useAdminUiPrefs();
  const [menus, setMenus] = useState<BaseDocument[]>([]);
  const [roles, setRoles] = useState<BaseDocument[]>([]);
  const [pageOptions, setPageOptions] = useState<
    Array<{ label: string; value: string; title: string }>
  >([]);
  const [roleOptions, setRoleOptions] = useState<
    Array<{ label: string; value: string }>
  >([
    { label: 'Admin', value: 'admin' },
    { label: 'Editor', value: 'editor' },
    { label: 'Viewer', value: 'viewer' },
  ]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'editor' | 'preview'>('editor');
  const [previewRole, setPreviewRole] = useState<string>('__public__');
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [location, setLocation] = useState<MenuLocation>('frontend');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [items, setItems] = useState<MenuItemNode[]>([]);
  const [dragState, setDragState] = useState<{
    scope: string;
    index: number;
  } | null>(null);
  const [dragOverState, setDragOverState] = useState<{
    scope: string;
    index: number;
  } | null>(null);

  const collectionOptions = schema.collections
    .filter((c) => !c.system)
    .map((c) => ({
      label: c.pluralLabel ?? c.label ?? c.slug,
      value: c.slug,
    }));
  const globalOptions = schema.globals.map((g) => ({
    label: g.label ?? g.slug,
    value: g.slug,
  }));

  const hasPagesCollection = schema.collections.some((c) => c.slug === 'pages');
  const hasPostsCollection = schema.collections.some((c) => c.slug === 'posts');

  const quickPageOptions = useMemo(() => {
    const out: Array<{ label: string; value: string; title: string }> = [
      { label: t.menusHomeOption, value: '/', title: 'Beranda' },
    ];
    if (hasPostsCollection) {
      out.push({ label: t.menusPostsOption, value: '/posts', title: 'Artikel' });
    }
    for (const p of pageOptions) {
      if (!out.some((o) => o.value === p.value)) {
        out.push(p);
      }
    }
    return out;
  }, [hasPostsCollection, pageOptions, t.menusHomeOption, t.menusPostsOption]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [menuRes, roleRes, pagesRes] = await Promise.all([
        api.listMenus(),
        api.listRoles().catch(() => null),
        hasPagesCollection
          ? api.listDocs('pages', { limit: 100 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setMenus(menuRes.docs);
      if (roleRes && roleRes.docs.length > 0) {
        setRoles(roleRes.docs);
        setRoleOptions(
          roleRes.docs.map((r) => ({
            label: String(r.name ?? r.slug),
            value: String(r.slug),
          })),
        );
      }
      if (pagesRes && Array.isArray(pagesRes.docs)) {
        setPageOptions(
          pagesRes.docs
            .map((doc) => {
              const slugVal =
                typeof doc.slug === 'string' ? doc.slug.trim() : '';
              if (!slugVal || slugVal === 'home') return null;
              const titleVal =
                typeof doc.title === 'string' && doc.title.trim()
                  ? doc.title.trim()
                  : slugVal;
              return {
                label: `${titleVal} (/${slugVal})`,
                value: `/${slugVal}`,
                title: titleVal,
              };
            })
            .filter(
              (
                item,
              ): item is { label: string; value: string; title: string } =>
                Boolean(item),
            ),
        );
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load menus',
      );
    } finally {
      setLoading(false);
    }
  }, [api, hasPagesCollection, message]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setLocation('frontend');
    setDescription('');
    setActive(true);
    setItems([createEmptyItem('frontend', 'custom')]);
    setDrawerTab('editor');
    setPreviewRole('__public__');
    setDrawerOpen(true);
  };

  const openEdit = (doc: BaseDocument) => {
    setEditing(doc);
    setName(String(doc.name ?? ''));
    setSlug(String(doc.slug ?? ''));
    setSlugTouched(true);
    const loc: MenuLocation = doc.location === 'admin' ? 'admin' : 'frontend';
    setLocation(loc);
    setDescription(typeof doc.description === 'string' ? doc.description : '');
    setActive(Boolean(doc.active));
    setItems(Array.isArray(doc.items) ? (doc.items as MenuItemNode[]) : []);
    setDrawerTab('editor');
    setPreviewRole(loc === 'admin' ? 'editor' : '__public__');
    setDrawerOpen(true);
  };

  const handleDuplicate = async (doc: BaseDocument) => {
    const existingSlugs = new Set(menus.map((m) => String(m.slug ?? '')));
    const baseSlug = `${String(doc.slug ?? 'menu')}-copy`;
    let candidateSlug = baseSlug;
    let counter = 2;
    while (existingSlugs.has(candidateSlug)) {
      candidateSlug = `${baseSlug}-${counter}`;
      counter++;
    }
    try {
      await api.createMenu({
        name: `${String(doc.name ?? 'Menu')} (Copy)`,
        slug: candidateSlug,
        location: doc.location === 'admin' ? 'admin' : 'frontend',
        description:
          typeof doc.description === 'string' ? doc.description : null,
        active: false,
        items: normalizeOrders(
          cloneMenuItemsWithNewIds(
            Array.isArray(doc.items) ? (doc.items as MenuItemNode[]) : [],
          ),
        ),
      });
      message.success(`Duplicated as "${candidateSlug}"`);
      await loadData();
      onMenusChanged?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to duplicate menu',
      );
    }
  };

  const previewRolePermissions = useMemo<RolePermissions | null>(() => {
    if (previewRole === '__public__' || previewRole === 'admin') return null;
    const roleDoc = roles.find((r) => String(r.slug) === previewRole);
    const perms = roleDoc?.permissions;
    if (!perms || typeof perms !== 'object' || Array.isArray(perms)) {
      return null;
    }
    return perms as RolePermissions;
  }, [previewRole, roles]);

  const previewItems = useMemo(
    () =>
      filterPreviewItems(
        normalizeOrders(items),
        location,
        previewRole,
        previewRolePermissions,
      ),
    [items, location, previewRole, previewRolePermissions],
  );

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      const res = await api.seedDefaultMenus();
      message.success(
        res.created.length > 0
          ? `Seeded: ${res.created.join(', ')}`
          : 'Default menus already exist',
      );
      await loadData();
      onMenusChanged?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to seed default menus',
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSyncSchema = async (doc: BaseDocument) => {
    setSyncingId(doc.id);
    try {
      const res = await api.syncMenu(doc.id);
      if (res.added.length > 0) {
        message.success(`Synced: added ${res.added.join(', ')}`);
      } else {
        message.info('Menu is already in sync with schema');
      }
      await loadData();
      onMenusChanged?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to sync menu',
      );
    } finally {
      setSyncingId(null);
    }
  };

  const handleExportJson = () => {
    const payload = {
      name: name || 'menu',
      slug: slug || 'menu',
      location,
      description: description || null,
      items: normalizeOrders(items),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'menu'}.menu.json`;
    a.click();
    URL.revokeObjectURL(url);
    message.success('Exported menu JSON');
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importJson) as unknown;
      const importedItems = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { items?: unknown }).items)
          ? (parsed as { items: unknown[] }).items
          : null;
      if (!importedItems) {
        message.error('JSON must be an array of menu items or { items: [...] }');
        return;
      }
      setItems(cloneMenuItemsWithNewIds(importedItems as MenuItemNode[]));
      setImportOpen(false);
      setImportJson('');
      message.success(`Imported ${importedItems.length} top-level item(s)`);
    } catch {
      message.error('Invalid JSON format');
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !slug.trim()) {
      message.warning('Menu name and slug are required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim(),
        location,
        description: description.trim() || null,
        active,
        items: normalizeOrders(items),
      };
      if (editing) {
        await api.updateMenu(editing.id, payload);
        message.success('Menu updated');
      } else {
        await api.createMenu(payload);
        message.success('Menu created');
      }
      setDrawerOpen(false);
      await loadData();
      onMenusChanged?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save menu',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (doc: BaseDocument, nextActive: boolean) => {
    try {
      await api.updateMenu(doc.id, { active: nextActive });
      setMenus((prev) =>
        prev.map((m) => (m.id === doc.id ? { ...m, active: nextActive } : m)),
      );
      message.success(nextActive ? 'Menu activated' : 'Menu paused');
      onMenusChanged?.();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteMenu(id);
      message.success('Menu deleted');
      await loadData();
      onMenusChanged?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete menu',
      );
    }
  };

  const updateItemAt = (
    list: MenuItemNode[],
    idx: number,
    patch: Partial<MenuItemNode>,
  ): MenuItemNode[] =>
    list.map((it, i) => (i === idx ? { ...it, ...patch } : it));

  const moveItemAt = (
    list: MenuItemNode[],
    from: number,
    to: number,
  ): MenuItemNode[] => {
    if (to < 0 || to >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved!);
    return copy;
  };

  const visibleMenus = useMemo(
    () =>
      isDeveloperMode
        ? menus
        : menus.filter((m) => m.location !== 'admin'),
    [isDeveloperMode, menus],
  );

  const isSimpleFrontend = !isDeveloperMode && location === 'frontend';

  const getAllowedItemTypeOptions = (isNested: boolean) => {
    if (location === 'frontend') {
      const frontendOptions: Array<{ label: string; value: MenuItemType }> = [
        { label: t.menusTypeCustom, value: 'custom' },
        ...(isDeveloperMode
          ? [
              { label: t.menusTypeCollection, value: 'collection' as const },
              ...(!isNested
                ? [{ label: t.menusTypeGroup, value: 'group' as const }]
                : []),
            ]
          : []),
      ];
      return frontendOptions;
    }
    return isNested
      ? ITEM_TYPE_OPTIONS.filter((o) => o.value !== 'group')
      : ITEM_TYPE_OPTIONS;
  };

  const renderItemEditor = (
    item: MenuItemNode,
    idx: number,
    list: MenuItemNode[],
    onUpdateList: (next: MenuItemNode[]) => void,
    isNested = false,
    scopeKey = 'root',
  ) => {
    const isDragging = dragState?.scope === scopeKey && dragState.index === idx;
    const isDragOver =
      dragOverState?.scope === scopeKey &&
      dragOverState.index === idx &&
      dragState?.scope === scopeKey &&
      dragState.index !== idx;

    return (
      <div
        key={item.id}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          setDragState({ scope: scopeKey, index: idx });
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          if (!dragState || dragState.scope !== scopeKey) return;
          e.preventDefault();
          e.stopPropagation();
          setDragOverState({ scope: scopeKey, index: idx });
        }}
        onDrop={(e) => {
          if (!dragState || dragState.scope !== scopeKey) return;
          e.preventDefault();
          e.stopPropagation();
          if (dragState.index !== idx) {
            onUpdateList(moveItemAt(list, dragState.index, idx));
          }
          setDragState(null);
          setDragOverState(null);
        }}
        onDragEnd={(e) => {
          e.stopPropagation();
          setDragState(null);
          setDragOverState(null);
        }}
        className={`rounded-lg transition ${isDragOver ? 'ring-2 ring-primary/40' : ''} ${isDragging ? 'opacity-60' : ''}`}
      >
      <Card
        size="small"
        className="border-border"
        title={
          <Space size={6}>
            <HolderOutlined className="cursor-grab opacity-50 active:cursor-grabbing" />
            <Tag className="m-0 text-[10px] uppercase">{item.type}</Tag>
            <span className="text-xs font-medium">{item.label || 'Untitled'}</span>
          </Space>
        }
      extra={
        <Space size={2}>
          <Button
            size="small"
            type="text"
            icon={<ArrowUpOutlined />}
            disabled={idx === 0}
            onClick={() => onUpdateList(moveItemAt(list, idx, idx - 1))}
          />
          <Button
            size="small"
            type="text"
            icon={<ArrowDownOutlined />}
            disabled={idx === list.length - 1}
            onClick={() => onUpdateList(moveItemAt(list, idx, idx + 1))}
          />
          <Button
            size="small"
            type="text"
            danger
            icon={<DeleteOutlined />}
            onClick={() => onUpdateList(list.filter((_, i) => i !== idx))}
          />
        </Space>
      }
    >
      <div className="space-y-3">
        {isSimpleFrontend && item.type !== 'group' ? (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                size="small"
                placeholder={t.menusLabelPlaceholder}
                value={item.label}
                onChange={(e) =>
                  onUpdateList(updateItemAt(list, idx, { label: e.target.value }))
                }
              />
              <Select
                size="small"
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder={t.menusQuickPickPage}
                value={
                  quickPageOptions.some((o) => o.value === item.target)
                    ? item.target
                    : undefined
                }
                options={quickPageOptions.map((o) => ({
                  label: o.label,
                  value: o.value,
                }))}
                onChange={(pickedUrl) => {
                  if (!pickedUrl) return;
                  const opt = quickPageOptions.find((o) => o.value === pickedUrl);
                  const shouldAutoLabel =
                    !item.label.trim() || item.label === 'New Link';
                  onUpdateList(
                    updateItemAt(list, idx, {
                      type: 'custom',
                      target: pickedUrl,
                      visibility: 'public',
                      ...(shouldAutoLabel && opt ? { label: opt.title } : {}),
                    }),
                  );
                }}
              />
            </div>
            <Input
              size="small"
              placeholder={t.menusUrlPlaceholder}
              value={item.target ?? ''}
              onChange={(e) =>
                onUpdateList(
                  updateItemAt(list, idx, {
                    type: 'custom',
                    target: e.target.value,
                    visibility: 'public',
                  }),
                )
              }
            />
            <Checkbox
              checked={Boolean(item.openInNewTab)}
              onChange={(e) =>
                onUpdateList(
                  updateItemAt(list, idx, { openInNewTab: e.target.checked }),
                )
              }
            >
              {t.menusOpenNewTab}
            </Checkbox>
          </>
        ) : (
          <>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Input
            size="small"
            placeholder="Label"
            value={item.label}
            onChange={(e) =>
              onUpdateList(updateItemAt(list, idx, { label: e.target.value }))
            }
          />
          <Select
            size="small"
            value={item.type}
            options={getAllowedItemTypeOptions(isNested)}
            onChange={(nextType) =>
              onUpdateList(
                updateItemAt(list, idx, {
                  type: nextType,
                  target: nextType === 'group' ? undefined : item.target,
                  children:
                    nextType === 'group' ? (item.children ?? []) : undefined,
                }),
              )
            }
          />
          <Select
            size="small"
            allowClear
            placeholder="Icon"
            value={item.icon}
            options={ICON_OPTIONS}
            onChange={(icon) =>
              onUpdateList(updateItemAt(list, idx, { icon }))
            }
          />
        </div>

        {item.type !== 'group' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {item.type === 'collection' ? (
              <Select
                size="small"
                placeholder="Select collection"
                value={item.target}
                options={collectionOptions}
                onChange={(target) =>
                  onUpdateList(updateItemAt(list, idx, { target }))
                }
              />
            ) : item.type === 'global' && location === 'admin' ? (
              <Select
                size="small"
                placeholder="Select global"
                value={item.target}
                options={globalOptions}
                onChange={(target) =>
                  onUpdateList(updateItemAt(list, idx, { target }))
                }
              />
            ) : item.type === 'system' && location === 'admin' ? (
              <Select
                size="small"
                placeholder="Select system page"
                value={item.target}
                options={SYSTEM_TARGET_OPTIONS}
                onChange={(target) =>
                  onUpdateList(updateItemAt(list, idx, { target }))
                }
              />
            ) : (
              <Input
                size="small"
                placeholder={t.menusUrlPlaceholder}
                value={item.target ?? ''}
                onChange={(e) =>
                  onUpdateList(
                    updateItemAt(list, idx, { target: e.target.value }),
                  )
                }
              />
            )}

            <Select
              size="small"
              value={item.visibility ?? 'public'}
              options={VISIBILITY_OPTIONS}
              onChange={(visibility) =>
                onUpdateList(updateItemAt(list, idx, { visibility }))
              }
            />
          </div>
        )}

        {item.type === 'group' && (
          <Select
            size="small"
            className="w-full"
            value={item.visibility ?? 'authenticated'}
            options={VISIBILITY_OPTIONS}
            onChange={(visibility) =>
              onUpdateList(updateItemAt(list, idx, { visibility }))
            }
          />
        )}

        {item.type !== 'group' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              size="small"
              placeholder="Badge (optional, e.g. New, Beta)"
              value={item.badge ?? ''}
              onChange={(e) =>
                onUpdateList(
                  updateItemAt(list, idx, {
                    badge: e.target.value || undefined,
                  }),
                )
              }
            />
            <Input
              size="small"
              placeholder="Description (optional, for dropdown/mega-menu)"
              value={item.description ?? ''}
              onChange={(e) =>
                onUpdateList(
                  updateItemAt(list, idx, {
                    description: e.target.value || undefined,
                  }),
                )
              }
            />
          </div>
        )}

        {item.visibility === 'roles' && (
          <Select
            size="small"
            mode="multiple"
            className="w-full"
            placeholder="Select allowed roles..."
            value={item.roles ?? []}
            options={roleOptions}
            onChange={(roles) =>
              onUpdateList(updateItemAt(list, idx, { roles }))
            }
          />
        )}

        {item.type === 'custom' && (
          <Checkbox
            checked={Boolean(item.openInNewTab)}
            onChange={(e) =>
              onUpdateList(
                updateItemAt(list, idx, { openInNewTab: e.target.checked }),
              )
            }
          >
            {t.menusOpenNewTab}
          </Checkbox>
        )}

        {item.type === 'group' && (
          <div className="space-y-2 border-l-2 border-border pl-3">
            {(item.children ?? []).map((child, childIdx) =>
              renderItemEditor(
                child,
                childIdx,
                item.children ?? [],
                (nextChildren) =>
                  onUpdateList(
                    updateItemAt(list, idx, { children: nextChildren }),
                  ),
                true,
                item.id,
              ),
            )}
            <Button
              size="small"
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() =>
                onUpdateList(
                  updateItemAt(list, idx, {
                    children: [
                      ...(item.children ?? []),
                      createEmptyItem(
                        location,
                        location === 'admin' ? 'collection' : 'custom',
                      ),
                    ],
                  }),
                )
              }
            >
              Add Child Item
            </Button>
          </div>
        )}

        {item.type !== 'group' && !isNested && (
          <div className="space-y-2 border-l-2 border-border/70 pl-3">
            {(item.children ?? []).map((child, childIdx) =>
              renderItemEditor(
                child,
                childIdx,
                item.children ?? [],
                (nextChildren) =>
                  onUpdateList(
                    updateItemAt(list, idx, { children: nextChildren }),
                  ),
                true,
                item.id,
              ),
            )}
            <Button
              size="small"
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() =>
                onUpdateList(
                  updateItemAt(list, idx, {
                    children: [
                      ...(item.children ?? []),
                      createEmptyItem(
                        location,
                        location === 'admin' ? 'collection' : 'custom',
                      ),
                    ],
                  }),
                )
              }
            >
              Add Submenu Item
            </Button>
          </div>
        )}
          </>
        )}
      </div>
    </Card>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            {t.menus}
          </Typography.Title>
          <Typography.Text type="secondary">
            {isDeveloperMode ? t.menusSubtitle : t.menusSimpleSubtitle}
          </Typography.Text>
        </div>
        <Space wrap>
          {isDeveloperMode && (
            <Button
              icon={<ThunderboltOutlined />}
              loading={seeding}
              onClick={() => void handleSeedDefaults()}
            >
              {t.menusSeedDefaults}
            </Button>
          )}
          <Button icon={<ReloadOutlined />} onClick={() => void loadData()}>
            {t.refresh}
          </Button>
          {isDeveloperMode && (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              {t.menusNewMenu}
            </Button>
          )}
        </Space>
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={visibleMenus}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: t.menusColName,
            dataIndex: 'name',
            key: 'name',
            render: (v: unknown) => (
              <span className="font-medium">{String(v ?? '')}</span>
            ),
          },
          ...(isDeveloperMode
            ? [
                {
                  title: t.menusColSlug,
                  dataIndex: 'slug',
                  key: 'slug',
                  render: (v: unknown) => (
                    <span className="font-mono text-xs">{String(v ?? '')}</span>
                  ),
                },
              ]
            : []),
          {
            title: t.menusColLocation,
            dataIndex: 'location',
            key: 'location',
            render: (v: unknown) => (
              <Tag color={v === 'admin' ? 'purple' : 'cyan'}>
                {v === 'admin' ? t.menusLocationAdmin : t.menusLocationFrontend}
              </Tag>
            ),
          },
          {
            title: t.menusColItems,
            dataIndex: 'items',
            key: 'items',
            render: (v: unknown) =>
              `${Array.isArray(v) ? v.length : 0} ${t.menusTopLevelSuffix}`,
          },
          {
            title: t.menusColActive,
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
            title: t.menusColActions,
            key: 'actions',
            width: 175,
            fixed: 'right',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={4}>
                {record.location === 'admin' && (
                  <Button
                    size="small"
                    type="text"
                    icon={<SyncOutlined />}
                    loading={syncingId === record.id}
                    title="Sync missing schema items"
                    onClick={() => void handleSyncSchema(record)}
                  />
                )}
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  title="Edit menu"
                  onClick={() => openEdit(record)}
                />
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  title="Duplicate menu"
                  onClick={() => void handleDuplicate(record)}
                />
                <Popconfirm
                  title="Delete this menu?"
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

      <Drawer
        open={drawerOpen}
        size="large"
        title={
          editing
            ? `${t.menusEditMenu}: ${String(editing.name ?? '')}`
            : t.menusNewMenu
        }
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button
            type="primary"
            loading={saving}
            onClick={() => void handleSave()}
          >
            {t.menusSaveMenu}
          </Button>
        }
      >
        <div className="space-y-5">
          {!isSimpleFrontend && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented
                value={drawerTab}
                onChange={(val) => setDrawerTab(val as 'editor' | 'preview')}
                options={[
                  { label: 'Editor', value: 'editor', icon: <EditOutlined /> },
                  {
                    label: 'Preview by Role',
                    value: 'preview',
                    icon: <EyeOutlined />,
                  },
                ]}
              />
              {drawerTab === 'preview' && (
                <Select
                  size="small"
                  className="min-w-[180px]"
                  value={previewRole}
                  onChange={setPreviewRole}
                  options={[
                    { label: 'Public / Anonymous', value: '__public__' },
                    ...roleOptions,
                  ]}
                />
              )}
            </div>
          )}

          {!isSimpleFrontend && drawerTab === 'preview' ? (
            <div className="space-y-4">
              <Typography.Text type="secondary" className="block text-xs">
                Simulated view for{' '}
                <strong>
                  {previewRole === '__public__'
                    ? 'Public / Anonymous'
                    : (roleOptions.find((r) => r.value === previewRole)?.label ??
                      previewRole)}
                </strong>{' '}
                as{' '}
                <strong>
                  {location === 'admin' ? 'Admin Sidebar' : 'Frontend Navbar'}
                </strong>
                . Filtered by item visibility and role permissions.
              </Typography.Text>

              {previewItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs opacity-60">
                  No menu items are visible for this role.
                </div>
              ) : location === 'admin' ? (
                <div className="max-w-xs rounded-xl border border-border bg-surface p-3 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 border-b border-border pb-2.5 px-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-[10px] font-bold text-white">
                      RV
                    </div>
                    <span className="text-sm font-semibold">
                      {schema.admin.branding.title ?? 'rvcms'}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {previewItems.map((node) =>
                      node.type === 'group' ? (
                        <div key={node.id} className="space-y-1">
                          <div className="px-2 text-[10px] font-semibold uppercase tracking-wider opacity-45">
                            {node.label}
                          </div>
                          {(node.children ?? []).map((child) => (
                            <div
                              key={child.id}
                              className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs hover:bg-canvas"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <span className="opacity-70">
                                  {renderPreviewIcon(child.icon)}
                                </span>
                                <span className="truncate">{child.label}</span>
                              </span>
                              {child.badge && (
                                <Tag
                                  color="blue"
                                  className="m-0 px-1.5 text-[10px] leading-4"
                                >
                                  {child.badge}
                                </Tag>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div key={node.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs hover:bg-canvas">
                            <span className="flex items-center gap-2 truncate">
                              <span className="opacity-70">
                                {renderPreviewIcon(node.icon)}
                              </span>
                              <span className="truncate">{node.label}</span>
                            </span>
                            {node.badge && (
                              <Tag
                                color="blue"
                                className="m-0 px-1.5 text-[10px] leading-4"
                              >
                                {node.badge}
                              </Tag>
                            )}
                          </div>
                          {Array.isArray(node.children) &&
                            node.children.length > 0 && (
                              <div className="ml-5 space-y-0.5 border-l border-border pl-2">
                                {node.children.map((child) => (
                                  <div
                                    key={child.id}
                                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] opacity-85"
                                  >
                                    <span className="truncate">{child.label}</span>
                                    {child.badge && (
                                      <Tag
                                        color="blue"
                                        className="m-0 px-1 text-[9px] leading-3"
                                      >
                                        {child.badge}
                                      </Tag>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                        </div>
                      ),
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 shadow-sm">
                  {previewItems.flatMap((node) =>
                    node.type === 'group' ? (node.children ?? []) : [node],
                  ).map((item) => (
                    <div key={item.id} className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas px-3 py-1 text-xs font-medium">
                        {renderPreviewIcon(item.icon)}
                        <span>{item.label}</span>
                        {item.badge && (
                          <Tag
                            color="cyan"
                            className="m-0 px-1.5 text-[10px] leading-4"
                          >
                            {item.badge}
                          </Tag>
                        )}
                      </span>
                      {Array.isArray(item.children) &&
                        item.children.length > 0 && (
                          <div className="min-w-[180px] rounded-lg border border-border bg-canvas/80 p-1.5 space-y-1">
                            {item.children.map((sub) => (
                              <div
                                key={sub.id}
                                className="rounded px-2 py-1 text-xs hover:bg-surface"
                              >
                                <div className="flex items-center justify-between gap-2 font-medium">
                                  <span>{sub.label}</span>
                                  {sub.badge && (
                                    <Tag
                                      color="cyan"
                                      className="m-0 px-1 text-[9px] leading-3"
                                    >
                                      {sub.badge}
                                    </Tag>
                                  )}
                                </div>
                                {sub.description && (
                                  <div className="text-[10px] opacity-60">
                                    {sub.description}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
          {isSimpleFrontend ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">{t.menusMenuName}</label>
                <Input
                  value={name}
                  placeholder="Main Navbar"
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (!editing && !slugTouched) {
                      setSlug(slugify(val));
                    }
                  }}
                />
              </div>
              <div className="flex items-end gap-2 pb-1">
                <Switch checked={active} onChange={setActive} />
                <span className="text-sm">{t.menusActive}</span>
              </div>
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">{t.menusMenuName}</label>
              <Input
                value={name}
                placeholder="Main Navbar"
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
                value={slug}
                placeholder="main-navbar"
                className="font-mono text-xs"
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">{t.menusColLocation}</label>
              <Select
                className="w-full"
                value={location}
                options={[
                  { label: t.menusLocationAdmin, value: 'admin' },
                  { label: t.menusLocationFrontend, value: 'frontend' },
                ]}
                onChange={(val) => setLocation(val as MenuLocation)}
              />
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Switch checked={active} onChange={setActive} />
              <span className="text-sm">{t.menusActive}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Description</label>
            <Input
              value={description}
              placeholder="Optional description"
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
            </>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Typography.Title level={5} className="!mb-0">
                {t.menusItemsHeading}
              </Typography.Title>
              <Space size={6} wrap>
                {!isSimpleFrontend && (
                  <>
                    <Button
                      size="small"
                      icon={<UploadOutlined />}
                      onClick={() => setImportOpen(true)}
                    >
                      Import JSON
                    </Button>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      onClick={handleExportJson}
                    >
                      Export JSON
                    </Button>
                    <Button
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() =>
                        setItems((prev) => [
                          ...prev,
                          createEmptyItem(location, 'group'),
                        ])
                      }
                    >
                      {t.menusAddGroup}
                    </Button>
                  </>
                )}
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<PlusOutlined />}
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      createEmptyItem(
                        location,
                        location === 'admin' ? 'collection' : 'custom',
                      ),
                    ])
                  }
                >
                  {t.menusAddLink}
                </Button>
              </Space>
            </div>

            {items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs opacity-60">
                {t.menusEmptyItems}
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item, idx) =>
                  renderItemEditor(item, idx, items, setItems),
                )}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </Drawer>

      <Modal
        open={importOpen}
        destroyOnHidden
        title="Import Menu Items JSON"
        onCancel={() => {
          setImportOpen(false);
          setImportJson('');
        }}
        onOk={handleImportJson}
        okText="Import Items"
      >
        <div className="space-y-3">
          <Typography.Text type="secondary" className="block text-xs">
            Paste exported menu JSON (<span className="font-mono">{'{ items: [...] }'}</span> or an array) or choose a <span className="font-mono">.json</span> file. All node IDs will be regenerated safely.
          </Typography.Text>
          <input
            type="file"
            accept="application/json,.json"
            className="text-xs"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => setImportJson(text));
            }}
          />
          <Input.TextArea
            rows={10}
            className="font-mono text-xs"
            placeholder='{ "items": [ ... ] }'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
