import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  DEFAULT_THEME_PRESETS,
  MemoryDatabaseAdapter,
  SYSTEM_COLLECTION_SLUGS,
  defineConfig,
  field,
  resolveConfig,
} from '../src/index.js';

describe('resolveConfig', () => {
  const db = new MemoryDatabaseAdapter();

  it('resolves a valid config with system collections and default theme presets', () => {
    const config = defineConfig({
      db,
      collections: [
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', required: true }),
            field.relation('author', { relationTo: 'users' }),
            field.media('cover'),
          ],
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          fields: [field.text('siteName', { required: true })],
        },
      ],
      admin: {
        branding: { title: 'My Blog CMS' },
        theme: {
          defaultTheme: 'midnight',
          presets: {
            midnight: {
              label: 'Midnight',
              algorithms: ['dark', 'compact'],
              token: { colorPrimary: '#722ed1' },
            },
          },
        },
      },
    });

    const resolved = resolveConfig(config);

    for (const sysSlug of SYSTEM_COLLECTION_SLUGS) {
      expect(resolved.collectionMap.has(sysSlug)).toBe(true);
      expect(resolved.collectionMap.get(sysSlug)?.system).toBe(true);
    }
    expect(resolved.collectionMap.has('posts')).toBe(true);
    expect(resolved.globalMap.has('site_settings')).toBe(true);
    expect(resolved.admin.branding.title).toBe('My Blog CMS');
    expect(resolved.admin.basePath).toBe('/admin');
    expect(resolved.admin.theme.defaultTheme).toBe('midnight');
    expect(Object.keys(resolved.admin.theme.presets)).toEqual(
      expect.arrayContaining([...Object.keys(DEFAULT_THEME_PRESETS), 'midnight']),
    );
  });

  it('rejects invalid collection slugs', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [{ slug: 'InvalidSlug', fields: [field.text('title')] }],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects reserved system collection slugs', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [{ slug: 'users', fields: [field.text('name')] }],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects duplicate collection slugs', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [
          { slug: 'posts', fields: [field.text('title')] },
          { slug: 'posts', fields: [field.text('name')] },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects duplicate global slugs', () => {
    expect(() =>
      resolveConfig({
        db,
        globals: [
          { slug: 'settings', fields: [field.text('a')] },
          { slug: 'settings', fields: [field.text('b')] },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects duplicate field names including nested array and blocks fields', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [
          {
            slug: 'posts',
            fields: [field.text('title'), field.text('title')],
          },
        ],
      }),
    ).toThrow(ConfigError);

    expect(() =>
      resolveConfig({
        db,
        collections: [
          {
            slug: 'pages',
            fields: [
              field.array('items', {
                fields: [field.text('label'), field.text('label')],
              }),
            ],
          },
        ],
      }),
    ).toThrow(ConfigError);

    expect(() =>
      resolveConfig({
        db,
        collections: [
          {
            slug: 'landing',
            fields: [
              field.blocks('sections', {
                blocks: [
                  {
                    type: 'hero',
                    fields: [field.text('heading'), field.text('heading')],
                  },
                ],
              }),
            ],
          },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects invalid relationTo targets', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [
          {
            slug: 'posts',
            fields: [field.relation('category', { relationTo: 'nonexistent' })],
          },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects invalid slug.from field references', () => {
    expect(() =>
      resolveConfig({
        db,
        collections: [
          {
            slug: 'posts',
            fields: [
              field.text('title'),
              field.slug('slug', { from: 'missingField' }),
            ],
          },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('rejects invalid admin.theme.defaultTheme', () => {
    expect(() =>
      resolveConfig({
        db,
        admin: {
          theme: {
            defaultTheme: 'nonexistent-theme',
          },
        },
      }),
    ).toThrow(ConfigError);
  });
});
