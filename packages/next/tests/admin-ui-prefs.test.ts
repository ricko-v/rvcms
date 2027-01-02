import type { MenuItemNode } from '@rvcms/core';
import { describe, expect, it } from 'vitest';
import {
  DEVELOPER_ONLY_ROUTES,
  filterMenuNodesForMode,
  getAdminDictionary,
  localizeCollectionLabel,
  localizeFieldColumnLabel,
  localizeSidebarLabel,
} from '../src/admin/lib/admin-ui-prefs.js';

describe('admin-ui-prefs (Tahap 1 Simple/Developer Mode & i18n)', () => {
  it('maintains exact key parity and non-empty labels between EN and ID dictionaries', () => {
    const en = getAdminDictionary('en');
    const id = getAdminDictionary('id');
    const enKeys = Object.keys(en).sort();
    const idKeys = Object.keys(id).sort();
    expect(idKeys).toEqual(enKeys);
    for (const key of enKeys as Array<keyof typeof en>) {
      expect(en[key].trim().length).toBeGreaterThan(0);
      expect(id[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('filters developer-only routes in simple mode and prunes empty groups', () => {
    const sample: MenuItemNode[] = [
      { id: 'dash', label: 'Dashboard', type: 'system', target: '/', order: 0 },
      {
        id: 'content',
        label: 'Collections',
        type: 'group',
        order: 1,
        children: [
          { id: 'pages', label: 'Pages', type: 'collection', target: 'pages', order: 0 },
          { id: 'posts', label: 'Posts', type: 'collection', target: 'posts', order: 1 },
        ],
      },
      {
        id: 'dev',
        label: 'System',
        type: 'group',
        order: 2,
        children: [
          { id: 'ct', label: 'Content Types', type: 'system', target: '/content-types', order: 0 },
          { id: 'keys', label: 'API Keys', type: 'system', target: '/api-keys', order: 1 },
          { id: 'hooks', label: 'Webhooks', type: 'system', target: '/webhooks', order: 2 },
        ],
      },
      {
        id: 'mixed',
        label: 'Settings',
        type: 'group',
        order: 3,
        children: [
          { id: 'themes', label: 'Themes', type: 'system', target: '/themes', order: 0 },
          { id: 'sys', label: 'System', type: 'system', target: '/system', order: 1 },
        ],
      },
    ];

    const simple = filterMenuNodesForMode(sample, 'simple');
    expect(simple.map((n) => n.id)).toEqual(['dash', 'content', 'mixed']);
    expect(simple.find((n) => n.id === 'dev')).toBeUndefined();
    expect(simple.find((n) => n.id === 'mixed')?.children?.map((c) => c.id)).toEqual([
      'themes',
    ]);

    const dev = filterMenuNodesForMode(sample, 'developer');
    expect(dev).toHaveLength(sample.length);
    expect(dev.find((n) => n.id === 'dev')?.children).toHaveLength(3);
    expect(DEVELOPER_ONLY_ROUTES.has('/content-types')).toBe(true);
    expect(DEVELOPER_ONLY_ROUTES.has('/themes')).toBe(false);
  });

  it('localizes standard routes and groups while preserving custom names', () => {
    expect(localizeSidebarLabel('/', 'Dashboard', 'id')).toBe('Beranda');
    expect(localizeSidebarLabel('/collections/pages', 'Pages', 'id')).toBe('Halaman');
    expect(localizeSidebarLabel('/collections/posts', 'Posts', 'id')).toBe('Artikel');
    expect(localizeSidebarLabel('/themes', 'Site Themes', 'id')).toBe('Tema & Tampilan');
    expect(localizeSidebarLabel('/globals/site_settings', 'Site Settings', 'id')).toBe(
      'Pengaturan Website',
    );
    expect(localizeSidebarLabel('group:g1', 'Collections', 'id')).toBe('Konten');
    expect(localizeSidebarLabel('group:g2', 'System', 'id')).toBe('Alat Developer');
    expect(localizeSidebarLabel('group:g2', 'System', 'id', 'simple')).toBe('Tampilan & Media');
    expect(localizeSidebarLabel('group:g2', 'System', 'en', 'simple')).toBe('Design & Media');
    expect(localizeFieldColumnLabel('updatedAt', 'updatedAt', 'id')).toBe('Diperbarui');
    expect(localizeFieldColumnLabel('updatedAt', 'updatedAt', 'en')).toBe('Updated');
    expect(localizeCollectionLabel('pages', 'Page', 'id', true)).toBe('Halaman');
    expect(localizeCollectionLabel('pages', 'Pages', 'id', false)).toBe('Halaman');
    expect(localizeCollectionLabel('posts', 'Post', 'id', true)).toBe('Artikel');
    expect(localizeSidebarLabel('/collections/products', 'Products', 'id')).toBe('Products');
    expect(localizeSidebarLabel('/collections/pages', 'Pages', 'en')).toBe('Pages');
  });
});
