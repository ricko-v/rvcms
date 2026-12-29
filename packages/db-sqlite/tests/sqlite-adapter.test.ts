import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConflictError, createRVCMS, field, resolveConfig } from '@rvcms/core';
import { runDatabaseAdapterContractTests } from '@rvcms/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSqliteDrizzleSchema, sqliteAdapter } from '../src/index.js';

runDatabaseAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'SqliteDatabaseAdapter (LibSQL :memory:)',
  async () => ({
    adapter: sqliteAdapter({ url: ':memory:' }),
  }),
);

describe('SqliteDatabaseAdapter specific behavior', () => {
  it('persists data across disconnect/reconnect with a file-based SQLite DB', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rvcms-sqlite-'));
    const dbFile = join(dir, 'test.sqlite');
    const url = `file:${dbFile}`;

    try {
      const adapter1 = sqliteAdapter({ url });
      const schema = resolveConfig({
        db: adapter1,
        collections: [
          {
            slug: 'items',
            fields: [field.text('name', { required: true })],
          },
        ],
      });

      await adapter1.init(schema);
      await adapter1.connect();
      await adapter1.syncSchema(schema);
      const created = await adapter1.create('items', { name: 'Persisted' });
      await adapter1.disconnect();

      const adapter2 = sqliteAdapter({ url });
      await adapter2.init(schema);
      await adapter2.connect();
      const loaded = await adapter2.findById('items', created.id);
      await adapter2.disconnect();

      expect(loaded?.name).toBe('Persisted');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('performs additive syncSchema migration preserving existing rows', async () => {
    const adapter = sqliteAdapter({ url: ':memory:' });
    const schemaV1 = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'items',
          fields: [field.text('name', { required: true })],
        },
      ],
    });

    await adapter.init(schemaV1);
    await adapter.connect();
    await adapter.syncSchema(schemaV1);
    const oldItem = await adapter.create('items', { name: 'Legacy' });

    const schemaV2 = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'items',
          fields: [
            field.text('name', { required: true }),
            field.text('subtitle'),
            field.number('rank', { integer: true }),
          ],
        },
      ],
    });

    await adapter.syncSchema(schemaV2);
    const stillThere = await adapter.findById('items', oldItem.id);
    expect(stillThere?.name).toBe('Legacy');
    expect(stillThere?.subtitle ?? null).toBeNull();

    const updated = await adapter.update('items', oldItem.id, {
      subtitle: 'Added later',
      rank: 1,
    });
    expect(updated?.subtitle).toBe('Added later');
    expect(updated?.rank).toBe(1);

    await adapter.disconnect();
  });

  it('maps unique constraint violations to ConflictError', async () => {
    const adapter = sqliteAdapter({ url: ':memory:' });
    const schema = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'items',
          fields: [field.slug('slug', { required: true, unique: true })],
        },
      ],
    });

    await adapter.init(schema);
    await adapter.connect();
    await adapter.syncSchema(schema);

    await adapter.create('items', { slug: 'unique-slug' });
    await expect(
      adapter.create('items', { slug: 'unique-slug' }),
    ).rejects.toThrow(ConflictError);

    await adapter.disconnect();
  });

  it('exposes valid Drizzle tables via buildSqliteDrizzleSchema', () => {
    const adapter = sqliteAdapter({ url: ':memory:' });
    const schema = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title')],
        },
      ],
    });

    const built = buildSqliteDrizzleSchema(schema, 'cms_');
    expect(built.tablePrefix).toBe('cms_');
    expect(built.globalsTableName).toBe('cms_globals');
    expect(built.tables.posts?.tableName).toBe('cms_posts');
    expect(built.drizzleTables.cms_posts).toBeDefined();
  });

  it('supports soft delete and restore on SQLite via deletedAt column', async () => {
    const cms = createRVCMS({
      db: sqliteAdapter({ url: ':memory:' }),
      collections: [
        {
          slug: 'posts',
          softDelete: true,
          fields: [field.text('title', { required: true })],
          access: {
            read: () => true,
            create: () => true,
            update: () => true,
            delete: () => true,
          },
        },
      ],
    });

    await cms.init();
    const req = { user: { id: 'u1', email: 'a@b.c', role: 'admin' as const } };

    const post = await cms.create('posts', { title: 'Trashable' }, { req });
    await cms.delete('posts', post.id, { req });

    expect((await cms.find('posts', {}, { req })).totalDocs).toBe(0);
    const trash = await cms.find('posts', { onlyDeleted: true }, { req });
    expect(trash.totalDocs).toBe(1);
    expect(trash.docs[0]?.deletedAt).toBeTruthy();

    const restored = await cms.restore('posts', post.id, { req });
    expect(restored.deletedAt ?? null).toBeNull();
    expect((await cms.find('posts', {}, { req })).totalDocs).toBe(1);

    await cms.delete('posts', post.id, { req, force: true });
    expect((await cms.find('posts', { includeDeleted: true }, { req })).totalDocs).toBe(0);

    await cms.close();
  });

  it('stores localized JSON fields and publishes due scheduled drafts on SQLite', async () => {
    const cms = createRVCMS({
      db: sqliteAdapter({ url: ':memory:' }),
      localization: {
        locales: [
          { code: 'en', label: 'English' },
          { code: 'id', label: 'Bahasa Indonesia' },
        ],
        defaultLocale: 'en',
        fallback: true,
      },
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true, localized: true })],
          access: { read: () => true, create: () => true, update: () => true },
        },
      ],
    });

    await cms.init();
    const req = { user: { id: 'u1', email: 'a@b.c', role: 'admin' as const } };

    const post = await cms.create(
      'posts',
      {
        title: { en: 'SQLite Hello', id: 'Halo SQLite' },
        status: 'draft',
        scheduledPublishAt: new Date(Date.now() - 10_000).toISOString(),
      },
      { req, locale: 'all' },
    );

    const idView = await cms.findById('posts', post.id, { req, locale: 'id' });
    expect(idView?.title).toBe('Halo SQLite');

    const published = await cms.publishDueScheduled({ req });
    expect(published.published).toHaveLength(1);

    const after = await cms.findById('posts', post.id, { req, locale: 'en' });
    expect(after?.status).toBe('published');
    expect(after?.title).toBe('SQLite Hello');

    await cms.close();
  });

  it('reads and upgrades legacy plain-text rows after localization is enabled', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rvcms-sqlite-legacy-'));
    const dbFile = join(dir, 'legacy.sqlite');
    const url = `file:${dbFile}`;
    const req = { user: { id: 'u1', email: 'a@b.c', role: 'admin' as const } };

    try {
      // Phase 1: insert plain-text row without localization
      const cmsV1 = createRVCMS({
        db: sqliteAdapter({ url }),
        collections: [
          {
            slug: 'posts',
            fields: [
              field.text('title', { required: true }),
              field.text('excerpt'),
            ],
            access: { read: () => true, create: () => true, update: () => true },
          },
        ],
      });
      await cmsV1.init();
      const created = await cmsV1.create(
        'posts',
        { title: 'Test', excerpt: 'ppp' },
        { req },
      );
      await cmsV1.close();

      // Phase 2: reopen same DB with localization enabled
      const cmsV2 = createRVCMS({
        db: sqliteAdapter({ url }),
        localization: {
          locales: [
            { code: 'en', label: 'English' },
            { code: 'id', label: 'Bahasa Indonesia' },
          ],
          defaultLocale: 'en',
          fallback: true,
        },
        collections: [
          {
            slug: 'posts',
            fields: [
              field.text('title', { required: true, localized: true }),
              field.text('excerpt', { localized: true }),
            ],
            access: { read: () => true, create: () => true, update: () => true },
          },
        ],
      });
      await cmsV2.init();

      const list = await cmsV2.find('posts', {}, { req });
      expect(list.totalDocs).toBe(1);
      expect(list.docs[0]?.title).toBe('Test');
      expect(list.docs[0]?.excerpt).toBe('ppp');

      const allDoc = await cmsV2.findById('posts', created.id, {
        req,
        locale: 'all',
      });
      expect(allDoc?.title).toEqual({ en: 'Test' });
      expect(allDoc?.excerpt).toEqual({ en: 'ppp' });

      const idFallback = await cmsV2.findById('posts', created.id, {
        req,
        locale: 'id',
      });
      expect(idFallback?.title).toBe('Test');

      // Updating Indonesian locale merges cleanly and preserves EN
      await cmsV2.update(
        'posts',
        created.id,
        { title: 'Uji Coba' },
        { req, locale: 'id' },
      );
      const after = await cmsV2.findById('posts', created.id, {
        req,
        locale: 'all',
      });
      expect(after?.title).toEqual({ en: 'Test', id: 'Uji Coba' });

      await cmsV2.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('persists dynamic content types, alters SQLite tables for new fields, and reloads them on restart', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rvcms-dyn-ct-'));
    const dbUrl = `file:${join(dir, 'dynamic.db')}`;
    const adminReq = {
      user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
      overrideAccess: true,
    };

    try {
      const cms1 = createRVCMS({
        db: sqliteAdapter({ url: dbUrl }),
        collections: [],
      });
      await cms1.init();

      const ct = await cms1.createContentType(
        {
          slug: 'catalog_items',
          label: 'Catalog Item',
          pluralLabel: 'Catalog Items',
          drafts: true,
          publicRead: true,
          fields: [
            { name: 'name', label: 'Name', type: 'text', required: true },
            { name: 'price', label: 'Price', type: 'number', required: true },
          ],
        },
        { req: adminReq },
      );

      const created = await cms1.create(
        'catalog_items',
        { name: 'Widget Pro', price: 99, status: 'published' },
        { req: adminReq },
      );

      // Add column at runtime
      await cms1.updateContentType(
        ct.id,
        {
          fields: [
            { name: 'name', label: 'Name', type: 'text', required: true },
            { name: 'price', label: 'Price', type: 'number', required: true },
            { name: 'discountPrice', label: 'Discount', type: 'number' },
          ],
        },
        { req: adminReq },
      );

      await cms1.update(
        'catalog_items',
        created.id,
        { discountPrice: 79 },
        { req: adminReq },
      );
      await cms1.close();

      // Fresh CMS instance reloads dynamic content type automatically on init()
      const cms2 = createRVCMS({
        db: sqliteAdapter({ url: dbUrl }),
        collections: [],
      });
      await cms2.init();

      const loaded = await cms2.findById('catalog_items', created.id, {
        req: { user: null },
      });
      expect(loaded?.name).toBe('Widget Pro');
      expect(loaded?.discountPrice).toBe(79);

      await cms2.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
