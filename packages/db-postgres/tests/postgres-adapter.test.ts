import { PGlite } from '@electric-sql/pglite';
import { ConflictError, createRVCMS, field, resolveConfig } from '@rvcms/core';
import { runDatabaseAdapterContractTests } from '@rvcms/core/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildPostgresDrizzleSchema, postgresAdapter } from '../src/index.js';

runDatabaseAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'PostgresDatabaseAdapter (PGlite)',
  async () => {
    const pglite = new PGlite();
    return {
      adapter: postgresAdapter({
        drizzle: drizzle(pglite),
        close: async () => {
          await pglite.close();
        },
      }),
    };
  },
);

describe('PostgresDatabaseAdapter specific behavior', () => {
  it('performs additive syncSchema migration preserving existing rows', async () => {
    const pglite = new PGlite();
    const adapter = postgresAdapter({
      drizzle: drizzle(pglite),
      close: () => pglite.close(),
    });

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
      rank: 2,
    });
    expect(updated?.subtitle).toBe('Added later');
    expect(updated?.rank).toBe(2);

    await adapter.disconnect();
  });

  it('maps unique constraint violations (23505) to ConflictError', async () => {
    const pglite = new PGlite();
    const adapter = postgresAdapter({
      drizzle: drizzle(pglite),
      close: () => pglite.close(),
    });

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

  it('creates native JSONB and TIMESTAMPTZ columns in PostgreSQL', async () => {
    const pglite = new PGlite();
    const adapter = postgresAdapter({
      drizzle: drizzle(pglite),
      close: () => pglite.close(),
    });

    const schema = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'events',
          fields: [
            field.date('startsAt', { includeTime: true }),
            field.json('payload'),
            field.boolean('active'),
          ],
        },
      ],
    });

    await adapter.init(schema);
    await adapter.connect();
    await adapter.syncSchema(schema);

    const colResult = await pglite.query<{
      column_name: string;
      data_type: string;
    }>(
      `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rv_events'`,
    );

    const typesByName = new Map(
      colResult.rows.map((r) => [r.column_name, r.data_type]),
    );
    expect(typesByName.get('startsAt')).toBe('timestamp with time zone');
    expect(typesByName.get('createdAt')).toBe('timestamp with time zone');
    expect(typesByName.get('payload')).toBe('jsonb');
    expect(typesByName.get('active')).toBe('boolean');

    await adapter.disconnect();
  });

  it('exposes valid Drizzle tables via buildPostgresDrizzleSchema', () => {
    const adapter = postgresAdapter({
      connectionString: 'postgres://localhost:5432/rvcms',
    });
    const schema = resolveConfig({
      db: adapter,
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title')],
        },
      ],
    });

    const built = buildPostgresDrizzleSchema(schema, 'cms_');
    expect(built.tablePrefix).toBe('cms_');
    expect(built.globalsTableName).toBe('cms_globals');
    expect(built.tables.posts?.tableName).toBe('cms_posts');
    expect(built.drizzleTables.cms_posts).toBeDefined();
  });

  it('supports soft delete and restore on PostgreSQL (TIMESTAMPTZ deletedAt)', async () => {
    const pglite = new PGlite();
    const cms = createRVCMS({
      db: postgresAdapter({
        drizzle: drizzle(pglite),
        close: () => pglite.close(),
      }),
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

    const post = await cms.create('posts', { title: 'PG Trashable' }, { req });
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

  it('stores and restores JSONB revision snapshots on PostgreSQL', async () => {
    const pglite = new PGlite();
    const cms = createRVCMS({
      db: postgresAdapter({
        drizzle: drizzle(pglite),
        close: () => pglite.close(),
      }),
      collections: [
        {
          slug: 'posts',
          versions: { maxPerDoc: 10 },
          fields: [
            field.text('title', { required: true }),
            field.json('meta'),
          ],
          access: {
            read: () => true,
            create: () => true,
            update: () => true,
          },
        },
      ],
    });

    await cms.init();
    const req = { user: { id: 'u1', email: 'a@b.c', role: 'admin' as const } };

    const post = await cms.create(
      'posts',
      { title: 'PG v1', meta: { step: 1 } },
      { req },
    );
    await cms.update(
      'posts',
      post.id,
      { title: 'PG v2', meta: { step: 2 } },
      { req },
    );

    const revs = await cms.listRevisions('posts', post.id, {}, { req });
    expect(revs.totalDocs).toBe(2);
    expect(revs.docs[0]?.version).toBe(2);

    const v1 = revs.docs.find((r) => r.version === 1)!;
    const restored = await cms.restoreRevision('posts', post.id, v1.id, {
      req,
    });
    expect(restored.title).toBe('PG v1');
    expect(restored.meta).toEqual({ step: 1 });

    await cms.close();
  });

  it('stores localized JSONB fields, supports search, and publishes scheduled drafts on PostgreSQL', async () => {
    const pglite = new PGlite();
    const cms = createRVCMS({
      db: postgresAdapter({
        drizzle: drizzle(pglite),
        close: () => pglite.close(),
      }),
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
        title: { en: 'Postgres Hello', id: 'Halo Postgres' },
        status: 'draft',
        scheduledPublishAt: new Date(Date.now() - 10_000).toISOString(),
      },
      { req, locale: 'all' },
    );

    const searched = await cms.find(
      'posts',
      { search: 'Halo', locale: 'id' },
      { req },
    );
    expect(searched.totalDocs).toBe(1);
    expect(searched.docs[0]?.title).toBe('Halo Postgres');

    const published = await cms.publishDueScheduled({ req });
    expect(published.published).toHaveLength(1);

    const after = await cms.findById('posts', post.id, { req, locale: 'en' });
    expect(after?.status).toBe('published');
    expect(after?.scheduledPublishAt ?? null).toBeNull();

    await cms.close();
  });

  it('persists dynamic roles and menus with JSONB permissions on PostgreSQL', async () => {
    const pglite = new PGlite();
    const cms = createRVCMS({
      db: postgresAdapter({
        drizzle: drizzle(pglite),
        close: () => pglite.close(),
      }),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true },
        },
      ],
    });

    await cms.init();
    const adminReq = {
      user: { id: 'u1', email: 'a@b.c', role: 'admin' as const },
    };

    const roles = await cms.ensureDefaultRoles();
    expect(roles.length).toBe(3);

    const seeded = await cms.seedDefaultMenus({ req: adminReq });
    expect(seeded.created).toEqual(['admin-sidebar', 'main-navbar']);

    const feMenus = await cms.getAccessibleMenus({
      location: 'frontend',
      req: { user: null },
    });
    expect(feMenus[0]?.items.map((i) => i.label)).toEqual(['Home', 'Posts']);

    await cms.close();
  });
});
