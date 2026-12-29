'use client';

import {
  ApiOutlined,
  CloudServerOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  FormOutlined,
  HistoryOutlined,
  KeyOutlined,
  MailOutlined,
  MenuOutlined,
  PictureOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SettingOutlined,
  SkinOutlined,
  SwapOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type {
  AuthUser,
  GlobalSearchHit,
  UserPermissionsMap,
} from '@rvcms/core';
import { App, Empty, Input, Modal, Spin, Tag, type InputRef } from 'antd';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { useRVCMSTheme } from '../theme/theme-provider.js';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  user: AuthUser;
  permissions?: UserPermissionsMap;
  onNavigate: (path: string) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: ReactNode;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  api,
  schema,
  user,
  permissions,
  onNavigate,
}: CommandPaletteProps) {
  const { message } = App.useApp();
  const { presets, allowUserSwitch, themeKey, setThemeKey } = useRVCMSTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [liveHits, setLiveHits] = useState<GlobalSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<InputRef>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      {
        id: 'nav-dashboard',
        group: 'Navigate',
        label: 'Dashboard',
        hint: 'Overview',
        keywords: 'home overview stats',
        icon: <DashboardOutlined />,
        action: () => onNavigate('/'),
      },
    ];

    const userCollections = schema.collections.filter(
      (c) =>
        !c.admin?.hidden &&
        !c.system &&
        (permissions?.collections[c.slug]?.read ?? true),
    );
    for (const col of userCollections) {
      const label = col.pluralLabel ?? col.label ?? col.slug;
      list.push({
        id: `nav-col-${col.slug}`,
        group: 'Navigate',
        label,
        hint: `/${col.slug}`,
        keywords: `collection list ${col.slug}`,
        icon: <FileTextOutlined />,
        action: () => onNavigate(`/collections/${col.slug}`),
      });
    }

    const visibleGlobals = schema.globals.filter(
      (g) => !g.admin?.hidden && (permissions?.globals[g.slug]?.read ?? true),
    );
    for (const g of visibleGlobals) {
      list.push({
        id: `nav-global-${g.slug}`,
        group: 'Navigate',
        label: g.label ?? g.slug,
        hint: 'Global',
        keywords: `settings global ${g.slug}`,
        icon: <SettingOutlined />,
        action: () => onNavigate(`/globals/${g.slug}`),
      });
    }

    list.push({
      id: 'nav-media',
      group: 'Navigate',
      label: 'Media Library',
      hint: 'Uploads',
      keywords: 'files images s3 uploads',
      icon: <PictureOutlined />,
      action: () => onNavigate('/media'),
    });

    const canSys = (key: keyof UserPermissionsMap['system']) =>
      permissions?.system?.[key] ?? user.role === 'admin';

    if (canSys('users')) {
      list.push({
        id: 'nav-users',
        group: 'System',
        label: 'Users',
        hint: 'Accounts',
        keywords: 'team accounts roles',
        icon: <TeamOutlined />,
        action: () => onNavigate('/users'),
      });
    }
    if (canSys('roles')) {
      list.push({
        id: 'nav-roles',
        group: 'System',
        label: 'Roles & Permissions',
        hint: 'RBAC',
        keywords: 'roles matrix access permissions',
        icon: <SafetyCertificateOutlined />,
        action: () => onNavigate('/roles'),
      });
    }
    if (canSys('menus')) {
      list.push({
        id: 'nav-menus',
        group: 'System',
        label: 'Menus',
        hint: 'Navigation',
        keywords: 'menu sidebar navbar links',
        icon: <MenuOutlined />,
        action: () => onNavigate('/menus'),
      });
    }
    if (canSys('forms')) {
      list.push({
        id: 'nav-forms',
        group: 'System',
        label: 'Forms',
        hint: 'Builder',
        keywords: 'forms submissions contact newsletter survey',
        icon: <FormOutlined />,
        action: () => onNavigate('/forms'),
      });
    }
    if (canSys('redirects')) {
      list.push({
        id: 'nav-redirects',
        group: 'System',
        label: 'Redirects',
        hint: 'SEO',
        keywords: 'redirects 301 302 seo url slug',
        icon: <SwapOutlined />,
        action: () => onNavigate('/redirects'),
      });
    }
    if (canSys('content_types')) {
      list.push({
        id: 'nav-content-types',
        group: 'System',
        label: 'Content Types',
        hint: 'Schema Studio',
        keywords: 'schema builder collections custom fields models',
        icon: <DatabaseOutlined />,
        action: () => onNavigate('/content-types'),
      });
    }
    if (canSys('system')) {
      list.push({
        id: 'nav-system',
        group: 'System',
        label: 'System & Backup',
        hint: 'Ops',
        keywords: 'system diagnostics health backup export restore json',
        icon: <CloudServerOutlined />,
        action: () => onNavigate('/system'),
      });
    }
    if (canSys('activity')) {
      list.push({
        id: 'nav-activity',
        group: 'System',
        label: 'Activity Log',
        hint: 'Audit Trail',
        keywords: 'audit history logs events',
        icon: <HistoryOutlined />,
        action: () => onNavigate('/activity'),
      });
    }
    if (canSys('api_keys')) {
      list.push({
        id: 'nav-api-keys',
        group: 'System',
        label: 'API Keys',
        hint: 'Tokens',
        keywords: 'bearer headless token',
        icon: <KeyOutlined />,
        action: () => onNavigate('/api-keys'),
      });
      list.push({
        id: 'nav-api-docs',
        group: 'System',
        label: 'API Explorer',
        hint: 'Interactive',
        keywords: 'openapi swagger rest explorer try api docs',
        icon: <ApiOutlined />,
        action: () => onNavigate('/api-docs'),
      });
    }
    if (canSys('webhooks')) {
      list.push({
        id: 'nav-webhooks',
        group: 'System',
        label: 'Webhooks',
        hint: 'Events',
        keywords: 'hooks hmac callback deploy',
        icon: <ThunderboltOutlined />,
        action: () => onNavigate('/webhooks'),
      });
    }
    if (canSys('email')) {
      list.push({
        id: 'nav-email',
        group: 'System',
        label: 'Email / SMTP',
        hint: 'Settings',
        keywords: 'mail smtp test',
        icon: <MailOutlined />,
        action: () => onNavigate('/email'),
      });
    }

    list.push({
      id: 'nav-openapi',
      group: 'System',
      label: 'OpenAPI 3.1 Spec',
      hint: 'JSON',
      keywords: 'swagger rest docs schema openapi',
      icon: <ApiOutlined />,
      action: () => {
        window.open(
          `${api.basePath}/openapi.json`,
          '_blank',
          'noopener,noreferrer',
        );
      },
    });

    for (const col of userCollections) {
      if (permissions?.collections[col.slug]?.create === false) continue;
      list.push({
        id: `create-${col.slug}`,
        group: 'Quick Create',
        label: `New ${col.label ?? col.slug}`,
        hint: 'Create',
        keywords: `add create new ${col.slug}`,
        icon: <PlusOutlined />,
        action: () => onNavigate(`/collections/${col.slug}/new`),
      });
    }

    if (allowUserSwitch && (permissions?.system?.theme ?? user.role === 'admin')) {
      for (const [key, preset] of Object.entries(presets)) {
        list.push({
          id: `theme-${key}`,
          group: 'Switch Theme',
          label: preset.label,
          hint: key === themeKey ? 'Active' : 'Theme',
          keywords: `theme appearance color ${key}`,
          icon: <SkinOutlined />,
          action: () => {
            void setThemeKey(key)
              .then(() => {
                message.success(`Theme saved to database: ${preset.label}`);
              })
              .catch((err) => {
                message.error(
                  err instanceof Error ? err.message : 'Failed to save theme',
                );
              });
          },
        });
      }
    }

    return list;
  }, [
    allowUserSwitch,
    api.basePath,
    message,
    onNavigate,
    permissions,
    presets,
    schema.collections,
    schema.globals,
    setThemeKey,
    themeKey,
    user.role,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const staticMatches = !q
      ? items
      : items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.group.toLowerCase().includes(q) ||
            (item.hint ?? '').toLowerCase().includes(q) ||
            (item.keywords ?? '').toLowerCase().includes(q),
        );

    const liveItems: PaletteItem[] =
      q.length >= 2
        ? liveHits.map((hit) => ({
            id: `live-${hit.collection}-${hit.id}`,
            group: 'Documents & Media',
            label: hit.title,
            hint: hit.status
              ? `${hit.collectionLabel} · ${hit.status}`
              : hit.collectionLabel,
            icon:
              hit.kind === 'media' ? (
                <PictureOutlined />
              ) : (
                <FileTextOutlined />
              ),
            action: () => onNavigate(hit.path),
          }))
        : [];

    return [...liveItems, ...staticMatches];
  }, [items, liveHits, onNavigate, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setLiveHits([]);
      setSearching(false);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setLiveHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void api
        .globalSearch(trimmed, 5)
        .then((res) => {
          if (!cancelled) setLiveHits(res.results);
        })
        .catch(() => {
          if (!cancelled) setLiveHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, open, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runItem = (item: PaletteItem) => {
    onClose();
    item.action();
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width={560}
      destroyOnHidden
      styles={{ body: { padding: 0 } }}
    >
      <div className="border-b border-border p-3">
        <Input
          ref={inputRef}
          variant="borderless"
          size="large"
          prefix={<SearchOutlined className="opacity-50" />}
          placeholder="Search documents, media, collections, or actions..."
          suffix={searching ? <Spin size="small" /> : null}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length === 0 ? 0 : (prev + 1) % filtered.length,
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length === 0
                  ? 0
                  : (prev - 1 + filtered.length) % filtered.length,
              );
            } else if (e.key === 'Enter' && filtered[activeIndex]) {
              e.preventDefault();
              runItem(filtered[activeIndex]);
            }
          }}
        />
      </div>

      <div className="max-h-96 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <div className="py-8">
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No matching commands"
            />
          </div>
        ) : (
          <div className="space-y-0.5">
            {filtered.map((item, idx) => {
              const showGroup =
                idx === 0 || filtered[idx - 1]?.group !== item.group;
              const isActive = idx === activeIndex;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-foreground/45">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-foreground hover:bg-canvas'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="opacity-75">{item.icon}</span>
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    {item.hint && (
                      <Tag className="m-0 shrink-0 text-[11px]">
                        {item.hint}
                      </Tag>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-foreground/50">
        <span>↑↓ to navigate · ↵ to run</span>
        <span>ESC to close</span>
      </div>
    </Modal>
  );
}
