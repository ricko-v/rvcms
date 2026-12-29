import { describe, expect, it } from 'vitest';
import {
  MemoryDatabaseAdapter,
  createRVCMS,
  field,
  parseCsvToRecords,
  serializeDocumentsToCsv,
  type CollectionConfig,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

describe('editorial features: revisions, CSV import/export, duplicate', () => {
  it('records revisions, supports restore, and prunes to maxPerDoc', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          versions: { maxPerDoc: 3 },
          fields: [
            field.text('title', { required: true }),
            field.text('summary'),
          ],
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

    const doc = await cms.create(
      'posts',
      { title: 'V1 Title', summary: 'Initial' },
      { req: adminReq },
    );
    await cms.update('posts', doc.id, { title: 'V2 Title' }, { req: adminReq });
    await cms.update(
      'posts',
      doc.id,
      { title: 'V3 Title', status: 'published' },
      { req: adminReq },
    );

    let revs = await cms.listRevisions('posts', doc.id, {}, { req: adminReq });
    expect(revs.totalDocs).toBe(3);
    expect(revs.docs.map((r) => r.version)).toEqual([3, 2, 1]);
    expect(revs.docs.map((r) => r.reason)).toEqual([
      'publish',
      'update',
      'create',
    ]);

    const v1 = revs.docs.find((r) => r.version === 1)!;
    const restored = await cms.restoreRevision('posts', doc.id, v1.id, {
      req: adminReq,
    });
    expect(restored.title).toBe('V1 Title');

    // Retention pruned oldest (v1), kept latest 3: v4 (restore), v3 (publish), v2 (update)
    revs = await cms.listRevisions('posts', doc.id, {}, { req: adminReq });
    expect(revs.totalDocs).toBe(3);
    expect(revs.docs.map((r) => r.version)).toEqual([4, 3, 2]);
    expect(revs.docs[0]?.reason).toBe('restore');

    await cms.close();
  });

  it('round-trips RFC-4180 CSV with quotes, commas, newlines, numbers, booleans, and JSON', () => {
    const col: CollectionConfig = {
      slug: 'articles',
      drafts: true,
      timestamps: true,
      fields: [
        field.text('title', { required: true }),
        field.number('views', { integer: true }),
        field.boolean('featured'),
        field.select('tags', {
          multiple: true,
          options: [
            { label: 'CMS', value: 'cms' },
            { label: 'Next', value: 'next' },
          ],
        }),
        field.json('meta'),
      ],
    };

    const csv = serializeDocumentsToCsv(col, [
      {
        id: 'doc-1',
        status: 'published',
        title: 'Hello, "World"\nLine 2',
        views: 42,
        featured: true,
        tags: ['cms', 'next'],
        meta: { author: 'Ricko' },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ]);

    const parsed = parseCsvToRecords(csv, col);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      id: 'doc-1',
      status: 'published',
      title: 'Hello, "World"\nLine 2',
      views: 42,
      featured: true,
      tags: ['cms', 'next'],
      meta: { author: 'Ricko' },
    });
  });

  it('imports documents in create and upsert modes with per-row error reporting', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', required: true, unique: true }),
            field.number('views', { integer: true, defaultValue: 0 }),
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

    const createRes = await cms.importDocuments(
      'posts',
      [
        { title: 'First Post', slug: 'first-post', views: 10 },
        { slug: 'missing-title' }, // invalid (missing required title)
        { title: 'Second Post', slug: 'second-post', views: 20 },
      ],
      { req: adminReq, mode: 'create' },
    );

    expect(createRes.created).toBe(2);
    expect(createRes.updated).toBe(0);
    expect(createRes.failed).toBe(1);
    expect(createRes.errors[0]?.index).toBe(1);

    const upsertRes = await cms.importDocuments(
      'posts',
      [
        { title: 'First Post Updated', slug: 'first-post', views: 99 },
        { title: 'Third Post', slug: 'third-post', views: 5 },
      ],
      { req: adminReq, mode: 'upsert' },
    );

    expect(upsertRes.created).toBe(1);
    expect(upsertRes.updated).toBe(1);
    expect(upsertRes.failed).toBe(0);

    const list = await cms.find('posts', { sort: 'slug' }, { req: adminReq });
    expect(list.totalDocs).toBe(3);
    expect(list.docs.find((d) => d.slug === 'first-post')?.views).toBe(99);

    await cms.close();
  });

  it('duplicates documents as draft and avoids unique slug collisions across repeated clones', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          admin: { useAsTitle: 'title' },
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', required: true, unique: true }),
          ],
          access: {
            read: () => true,
            create: () => true,
          },
        },
      ],
    });

    await cms.init();

    const orig = await cms.create(
      'posts',
      { title: 'Release Guide', slug: 'release-guide', status: 'published' },
      { req: adminReq },
    );

    const copy1 = await cms.duplicate('posts', orig.id, { req: adminReq });
    expect(copy1.id).not.toBe(orig.id);
    expect(copy1.status).toBe('draft');
    expect(copy1.title).toBe('Release Guide (Copy)');
    expect(copy1.slug).toBe('release-guide-copy');

    const copy2 = await cms.duplicate('posts', orig.id, { req: adminReq });
    expect(copy2.slug).toMatch(/^release-guide-copy-[a-z0-9]+$/);
    expect(copy2.status).toBe('draft');

    await cms.close();
  });
});
