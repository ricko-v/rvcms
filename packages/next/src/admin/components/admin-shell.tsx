'use client';

import {
  ApiOutlined,
  AppstoreOutlined,
  BgColorsOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  ExportOutlined,
  FileTextOutlined,
  FolderOutlined,
  FormOutlined,
  GlobalOutlined,
  HistoryOutlined,
  KeyOutlined,
  LinkOutlined,
  LockOutlined,
  LogoutOutlined,
  MailOutlined,
  MenuOutlined,
  PictureOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SettingOutlined,
  SkinOutlined,
  SwapOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type {
  AuthUser,
  MenuItemNode,
  ResolvedMenu,
  UserPermissionsMap,
} from '@rvcms/core';
import {
  App,
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  Layout,
  Menu,
  Modal,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ItemType } from 'antd/es/menu/interface';
import { useEffect, useState, type ReactNode } from 'react';
import {
  filterMenuNodesForMode,
  localizeSidebarLabel,
  resolveAdminMenuRoute,
  useAdminUiPrefs,
  type AdminStudioMode,
  type AdminUiLocale,
} from '../lib/admin-ui-prefs.js';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { useRVCMSTheme } from '../theme/theme-provider.js';
import { AccountSecurityModal } from './account-security-modal.js';
import { AdminAppearanceModal } from './admin-appearance-modal.js';
import { CommandPalette } from './command-palette.js';

export interface AdminShellProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  user: AuthUser;
  permissions?: UserPermissionsMap;
  adminMenu?: ResolvedMenu | null;
  routePath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  children: ReactNode;
}

function renderMenuIcon(name?: string): ReactNode {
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
    case 'skin':
      return <SkinOutlined />;
    case 'history':
      return <HistoryOutlined />;
    case 'key':
      return <KeyOutlined />;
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
    default:
      return undefined;
  }
}

function renderNodeLabel(label: string, badge?: string): ReactNode {
  if (!badge) return label;
  return (
    <span className="flex items-center justify-between gap-2">
      <span className="truncate">{label}</span>
      <Tag color="blue" className="m-0 px-1.5 text-[10px] leading-4">
        {badge}
      </Tag>
    </span>
  );
}

function convertMenuNodes(
  nodes: MenuItemNode[],
  locale: AdminUiLocale,
  mode: AdminStudioMode,
): ItemType[] {
  return nodes.map((node) => {
    if (node.type === 'group') {
      const groupKey = `group:${node.id}`;
      return {
        type: 'group' as const,
        key: groupKey,
        label: localizeSidebarLabel(groupKey, node.label, locale, mode),
        children: convertMenuNodes(node.children ?? [], locale, mode),
      };
    }
    const key = resolveAdminMenuRoute(node);
    const label = localizeSidebarLabel(key, node.label, locale, mode);
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    if (hasChildren) {
      return {
        key,
        icon: renderMenuIcon(node.icon),
        label: renderNodeLabel(label, node.badge),
        children: convertMenuNodes(node.children!, locale, mode),
      };
    }
    return {
      key,
      icon: renderMenuIcon(node.icon),
      label: renderNodeLabel(label, node.badge),
    };
  });
}

export function AdminShell({
  api,
  schema,
  user,
  permissions,
  adminMenu,
  routePath,
  onNavigate,
  onLogout,
  children,
}: AdminShellProps) {
  const { message } = App.useApp();
  const {
    themeKey,
    presets,
    allowUserSwitch,
    savingTheme,
    effectiveCustomization,
    setThemeKey,
  } = useRVCMSTheme();
  const { locale, setLocale, studioMode, setStudioMode, isDeveloperMode, t } =
    useAdminUiPrefs();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [appearanceModalOpen, setAppearanceModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordForm] = Form.useForm<{
    currentPassword: string;
    newPassword: string;
  }>();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const canSys = (key: keyof UserPermissionsMap['system']) =>
    permissions?.system?.[key] ?? user.role === 'admin';

  const defaultBrandTitle = schema.admin.branding.title ?? 'rvcms';
  const brandTitle =
    effectiveCustomization.brandTitle?.trim() || defaultBrandTitle;
  const rawBrandLogo =
    effectiveCustomization.brandLogo?.trim() || schema.admin.branding.logo || '';
  const brandLogo =
    (rawBrandLogo.startsWith('/') &&
      !rawBrandLogo.startsWith('//') &&
      !rawBrandLogo.startsWith('/\\')) ||
    rawBrandLogo.startsWith('https://') ||
    rawBrandLogo.startsWith('http://')
      ? rawBrandLogo
      : '';
  const userCollections = schema.collections.filter(
    (c) =>
      !c.admin?.hidden &&
      !c.system &&
      (permissions?.collections[c.slug]?.read ?? true),
  );
  const visibleGlobals = schema.globals.filter(
    (g) => !g.admin?.hidden && (permissions?.globals[g.slug]?.read ?? true),
  );

  const handleChangePassword = async (vals: {
    currentPassword: string;
    newPassword: string;
  }) => {
    setChangingPassword(true);
    try {
      await api.changePassword(vals);
      message.success('Password updated successfully');
      passwordForm.resetFields();
      setPasswordModalOpen(false);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to change password',
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const selectedKey = routePath.startsWith('/collections/')
    ? `/collections/${routePath.split('/')[2] ?? ''}`
    : routePath.startsWith('/globals/')
      ? `/globals/${routePath.split('/')[2] ?? ''}`
      : routePath;

  const designMediaItems: ItemType[] = [
    ...(canSys('theme')
      ? [{ key: '/themes', icon: <SkinOutlined />, label: t.siteThemes }]
      : []),
    ...(canSys('media') || user.role === 'viewer'
      ? [{ key: '/media', icon: <PictureOutlined />, label: t.mediaLibrary }]
      : []),
    ...(canSys('menus')
      ? [{ key: '/menus', icon: <MenuOutlined />, label: t.menus }]
      : []),
    ...(canSys('forms')
      ? [{ key: '/forms', icon: <FormOutlined />, label: t.forms }]
      : []),
  ];

  const settingsTeamItems: ItemType[] = [
    ...visibleGlobals.map((g) => ({
      key: `/globals/${g.slug}`,
      icon: <SettingOutlined />,
      label: localizeSidebarLabel(
        `/globals/${g.slug}`,
        g.label ?? g.slug,
        locale,
      ),
    })),
    ...(canSys('users')
      ? [{ key: '/users', icon: <TeamOutlined />, label: t.users }]
      : []),
  ];

  const developerItems: ItemType[] = isDeveloperMode
    ? [
        ...(canSys('content_types')
          ? [
              {
                key: '/content-types',
                icon: <DatabaseOutlined />,
                label: t.contentTypes,
              },
            ]
          : []),
        ...(canSys('roles')
          ? [
              {
                key: '/roles',
                icon: <SafetyCertificateOutlined />,
                label: t.roles,
              },
            ]
          : []),
        ...(canSys('redirects')
          ? [
              {
                key: '/redirects',
                icon: <SwapOutlined />,
                label: t.redirects,
              },
            ]
          : []),
        ...(canSys('system')
          ? [
              {
                key: '/system',
                icon: <CloudServerOutlined />,
                label: t.systemBackup,
              },
            ]
          : []),
        ...(canSys('activity')
          ? [
              {
                key: '/activity',
                icon: <HistoryOutlined />,
                label: t.activityLog,
              },
            ]
          : []),
        ...(canSys('api_keys')
          ? [
              { key: '/api-keys', icon: <KeyOutlined />, label: t.apiKeys },
              {
                key: '/api-docs',
                icon: <ApiOutlined />,
                label: t.apiExplorer,
              },
            ]
          : []),
        ...(canSys('webhooks')
          ? [
              {
                key: '/webhooks',
                icon: <ThunderboltOutlined />,
                label: t.webhooks,
              },
            ]
          : []),
        ...(canSys('email')
          ? [{ key: '/email', icon: <MailOutlined />, label: t.emailSmtp }]
          : []),
      ]
    : [];

  const fallbackMenuItems: ItemType[] = [
    {
      key: '/',
      icon: <DashboardOutlined />,
      label: t.dashboard,
    },
    ...(userCollections.length > 0
      ? [
          {
            type: 'group' as const,
            label: t.contentGroup,
            children: userCollections.map((col) => ({
              key: `/collections/${col.slug}`,
              icon: <FileTextOutlined />,
              label: localizeSidebarLabel(
                `/collections/${col.slug}`,
                col.pluralLabel ?? col.label ?? col.slug,
                locale,
              ),
            })),
          },
        ]
      : []),
    ...(designMediaItems.length > 0
      ? [
          {
            type: 'group' as const,
            label: t.designMediaGroup,
            children: designMediaItems,
          },
        ]
      : []),
    ...(settingsTeamItems.length > 0
      ? [
          {
            type: 'group' as const,
            label: t.settingsTeamGroup,
            children: settingsTeamItems,
          },
        ]
      : []),
    ...(developerItems.length > 0
      ? [
          {
            type: 'group' as const,
            label: t.developerGroup,
            children: developerItems,
          },
        ]
      : []),
  ];

  const menuItems =
    adminMenu && adminMenu.items.length > 0
      ? convertMenuNodes(
          filterMenuNodesForMode(adminMenu.items, studioMode),
          locale,
          studioMode,
        )
      : fallbackMenuItems;

  const handleMenuClick = (key: string) => {
    setMobileOpen(false);
    if (key.startsWith('external:')) {
      window.open(key.slice('external:'.length), '_blank', 'noopener,noreferrer');
      return;
    }
    onNavigate(key);
  };

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-border px-5">
        {brandLogo ? (
          <img
            src={brandLogo}
            alt={brandTitle}
            className="h-8 w-8 shrink-0 rounded-lg object-cover"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-white">
            {brandTitle.slice(0, 2).toUpperCase()}
          </div>
        )}
        <Typography.Text strong className="truncate text-base tracking-tight">
          {brandTitle}
        </Typography.Text>
      </div>
      <div className="rvcms-sidebar-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain py-3">
        <Menu
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={({ key }) => handleMenuClick(key)}
          className="border-inline-end-none bg-transparent"
        />
      </div>
      <div className="shrink-0 border-t border-border px-4 py-3">
        <Tooltip title={t.developerModeHint} placement="right">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-medium text-foreground/75">
              <CodeOutlined />
              <span>{isDeveloperMode ? t.developerMode : t.simpleMode}</span>
            </span>
            <Switch
              size="small"
              aria-label={t.developerMode}
              checked={isDeveloperMode}
              onChange={(checked) =>
                setStudioMode(checked ? 'developer' : 'simple')
              }
            />
          </div>
        </Tooltip>
      </div>
    </div>
  );

  return (
    <Layout className="min-h-screen bg-canvas">
      <Layout.Sider
        width={260}
        trigger={null}
        style={{
          position: 'sticky',
          top: 0,
          height: '100dvh',
          alignSelf: 'flex-start',
          overflow: 'hidden',
          minWidth: 260,
          flexShrink: 0,
        }}
        className="rvcms-admin-sider hidden shrink-0 border-r border-border lg:block"
      >
        {sidebarContent}
      </Layout.Sider>

      <Drawer
        open={mobileOpen}
        placement="left"
        size="default"
        onClose={() => setMobileOpen(false)}
        styles={{
          body: {
            padding: 0,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          },
        }}
        className="lg:hidden"
      >
        {sidebarContent}
      </Drawer>

      <Layout className="min-w-0 bg-canvas">
        <Layout.Header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="text"
              icon={<MenuOutlined />}
              onClick={() => setMobileOpen(true)}
              className="lg:hidden"
            />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8 items-center gap-2 rounded-lg border border-border bg-canvas/70 px-2.5 text-xs text-foreground/60 transition-colors hover:border-primary hover:text-foreground"
            >
              <SearchOutlined />
              <span className="hidden sm:inline">{t.quickJump}</span>
              <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-foreground/50 sm:inline">
                ⌘K
              </kbd>
            </button>
            {isDeveloperMode && (
              <span className="hidden text-xs font-mono uppercase tracking-wider text-foreground/50 md:inline">
                {schema.db.dialect} · {schema.storage?.provider ?? 'no-storage'}
              </span>
            )}
          </div>

          <Space size={8}>
            <Tooltip title={t.viewSite}>
              <Button
                size="small"
                icon={<ExportOutlined />}
                href="/"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="hidden xl:inline">{t.viewSite}</span>
              </Button>
            </Tooltip>

            <Segmented
              size="small"
              value={locale}
              onChange={(val) => setLocale(val === 'id' ? 'id' : 'en')}
              options={[
                { label: 'ID', value: 'id' },
                { label: 'EN', value: 'en' },
              ]}
            />

            {allowUserSwitch && canSys('theme') && (
              <>
                <Tooltip title={t.appearanceTooltip}>
                  <Button
                    size="small"
                    icon={<BgColorsOutlined />}
                    onClick={() => setAppearanceModalOpen(true)}
                  >
                    <span className="hidden md:inline">{t.appearance}</span>
                  </Button>
                </Tooltip>
                <Select
                  size="small"
                  loading={savingTheme}
                  disabled={savingTheme}
                  value={themeKey}
                  onChange={(nextKey) => {
                    void setThemeKey(nextKey)
                      .then(() => {
                        message.success(
                          `Theme saved to database: ${presets[nextKey]?.label ?? nextKey}`,
                        );
                      })
                      .catch((err) => {
                        message.error(
                          err instanceof Error
                            ? err.message
                            : 'Failed to save theme',
                        );
                      });
                  }}
                  suffix={<SkinOutlined />}
                  popupMatchSelectWidth={false}
                  className="min-w-[144px]"
                  options={Object.entries(presets).map(([key, preset]) => ({
                    value: key,
                    label: preset.label,
                  }))}
                />
              </>
            )}

            <Dropdown
              menu={{
                items: [
                  {
                    key: 'identity',
                    disabled: true,
                    label: (
                      <div className="py-1">
                        <div className="font-medium text-foreground">
                          {user.name ?? user.email}
                        </div>
                        <div className="text-xs opacity-60">
                          {user.email} ({user.role})
                        </div>
                      </div>
                    ),
                  },
                  { type: 'divider' },
                  {
                    key: 'security-sessions',
                    icon: <SafetyCertificateOutlined />,
                    label: t.securitySessions,
                    onClick: () => setSecurityModalOpen(true),
                  },
                  {
                    key: 'change-password',
                    icon: <LockOutlined />,
                    label: t.changePassword,
                    onClick: () => setPasswordModalOpen(true),
                  },
                  {
                    key: 'logout',
                    danger: true,
                    icon: <LogoutOutlined />,
                    label: t.signOut,
                    onClick: onLogout,
                  },
                ],
              }}
            >
              <button
                type="button"
                className="flex items-center gap-2 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary"
              >
                <Avatar size="small" icon={<UserOutlined />} className="bg-primary" />
                <span className="hidden sm:inline">{user.name ?? user.email}</span>
              </button>
            </Dropdown>
          </Space>
        </Layout.Header>

        <Layout.Content className="p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </Layout.Content>
      </Layout>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        api={api}
        schema={schema}
        user={user}
        permissions={permissions}
        onNavigate={onNavigate}
      />

      <AdminAppearanceModal
        open={appearanceModalOpen}
        onClose={() => setAppearanceModalOpen(false)}
        defaultBrandTitle={defaultBrandTitle}
      />

      <AccountSecurityModal
        open={securityModalOpen}
        onClose={() => setSecurityModalOpen(false)}
        api={api}
        initialTwoFactorEnabled={Boolean(user.twoFactorEnabled)}
      />

      <Modal
        open={passwordModalOpen}
        title="Change Password"
        onCancel={() => setPasswordModalOpen(false)}
        onOk={() => passwordForm.submit()}
        confirmLoading={changingPassword}
        okText="Update Password"
      >
        <Form
          form={passwordForm}
          layout="vertical"
          onFinish={(vals) => void handleChangePassword(vals)}
        >
          <Form.Item
            name="currentPassword"
            label="Current Password"
            rules={[{ required: true, message: 'Enter current password' }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="New Password"
            rules={[
              { required: true, message: 'Enter new password' },
              { min: 8, message: 'Minimum 8 characters' },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </Layout>
  );
}
