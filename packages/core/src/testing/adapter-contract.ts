import { createRVCMS } from '../engine/rvcms.js';
import { resolveConfig } from '../schema/config.js';
import type { DatabaseAdapter } from '../types/adapters.js';
import type { ResolvedSchema } from '../types/config.js';
import { field } from '../types/fields.js';
import type { BaseDocument } from '../types/schema.js';

export interface ContractTestApi {
  describe: (name: string, fn: () => void) => void;
  it: (name: string, fn: () => Promise<void> | void) => void;
  beforeEach: (fn: () => Promise<void> | void) => void;
  afterEach: (fn: () => Promise<void> | void) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect: (value: unknown) => any;
}

export interface ContractAdapterHandle {
  adapter: DatabaseAdapter;
  cleanup?: () => Promise<void>;
}

export function createContractTestSchema(adapter: DatabaseAdapter): ResolvedSchema {
  return resolveConfig({
    db: adapter,
    collections: [
      {
        slug: 'articles',
        fields: [
          field.text('title', { required: true, indexed: true }),
          field.textarea('summary'),
          field.richtext('body', { format: 'tiptap-json' }),
          field.number('views', { integer: true, defaultValue: 0 }),
          field.number('rating'),
          field.boolean('featured', { defaultValue: false }),
          field.date('publishedAt', { includeTime: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.select('category', {
            options: [
              { label: 'Tech', value: 'tech' },
              { label: 'News', value: 'news' },
              { label: 'Guide', value: 'guide' },
            ],
          }),
          field.select('tags', {
            multiple: true,
            options: [
              { label: 'CMS', value: 'cms' },
              { label: 'Next.js', value: 'nextjs' },
              { label: 'SQL', value: 'sql' },
            ],
          }),
          field.media('cover'),
          field.relation('author', { relationTo: 'users' }),
          field.relation('reviewers', { relationTo: 'users', multiple: true }),
          field.json('meta'),
          field.array('links', {
            fields: [
              field.text('label', { required: true }),
              field.text('url', { required: true }),
            ],
          }),
          field.blocks('layout', {
            blocks: [
              {
                type: 'hero',
                fields: [field.text('heading', { required: true })],
              },
              {
                type: 'note',
                fields: [field.text('text', { required: true })],
              },
            ],
          }),
        ],
      },
      {
        slug: 'notes',
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true }),
          field.text('ownerId', { required: true }),
        ],
        access: {
          read: ({ req }) => {
            if (!req.user) return false;
            if (req.user.role === 'admin') return true;
            return { ownerId: { equals: req.user.id } };
          },
          create: ({ req }) => Boolean(req.user),
          update: ({ req }) => {
            if (!req.user) return false;
            if (req.user.role === 'admin') return true;
            return { ownerId: { equals: req.user.id } };
          },
          delete: ({ req }) => {
            if (!req.user) return false;
            if (req.user.role === 'admin') return true;
            return { ownerId: { equals: req.user.id } };
          },
        },
        hooks: {
          beforeChange: [
            ({ data }) => ({
              ...data,
              title:
                typeof data.title === 'string' ? data.title.trim() : data.title,
            }),
          ],
          afterRead: [
            ({ data }) => ({
              ...data,
              hydrated: true,
            }),
          ],
        },
      },
    ],
    globals: [
      {
        slug: 'site_settings',
        fields: [
          field.text('siteName', { required: true }),
          field.text('tagline'),
          field.boolean('maintenanceMode'),
        ],
      },
    ],
  });
}

export function runDatabaseAdapterContractTests(
  api: ContractTestApi,
  suiteName: string,
  factory: () => Promise<ContractAdapterHandle>,
): void {
  const { describe, it, beforeEach, afterEach, expect } = api;

  describe(`DatabaseAdapter Contract: ${suiteName}`, () => {
    let handle: ContractAdapterHandle;
    let adapter: DatabaseAdapter;
    let schema: ResolvedSchema;

    beforeEach(async () => {
      handle = await factory();
      adapter = handle.adapter;
      schema = createContractTestSchema(adapter);
      await adapter.init(schema);
      await adapter.connect();
      await adapter.syncSchema(schema);
    });

    afterEach(async () => {
      await adapter.disconnect();
      if (handle.cleanup) {
        await handle.cleanup();
      }
    });

    it('creates and retrieves documents preserving all 13 field types', async () => {
      const payload = {
        title: 'Full Feature Post',
        summary: 'A summary',
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] },
          ],
        },
        views: 42,
        rating: 4.75,
        featured: true,
        publishedAt: '2026-12-26T10:30:00.000Z',
        slug: 'full-feature-post',
        category: 'tech',
        tags: ['cms', 'nextjs'],
        cover: 'media-123',
        author: 'user-1',
        reviewers: ['user-2', 'user-3'],
        meta: { tier: 'pro', score: 99, nested: { ok: true } },
        links: [
          { label: 'Docs', url: 'https://rvcms.dev/docs' },
          { label: 'GitHub', url: 'https://github.com/rvcms' },
        ],
        layout: [
          { blockType: 'hero', heading: 'Welcome' },
          { blockType: 'note', text: 'Built with RVCMS' },
        ],
        status: 'published',
      };

      const created = await adapter.create('articles', payload);
      expect(created.id).toBeTruthy();
      expect(created.createdAt).toBeTruthy();
      expect(created.updatedAt).toBeTruthy();

      const fetched = await adapter.findById('articles', created.id);
      expect(fetched).not.toBeNull();
      expect(fetched?.title).toBe('Full Feature Post');
      expect(fetched?.summary).toBe('A summary');
      expect(fetched?.body).toEqual(payload.body);
      expect(fetched?.views).toBe(42);
      expect(fetched?.rating).toBeCloseTo(4.75, 5);
      expect(fetched?.featured).toBe(true);
      expect(fetched?.publishedAt).toBe('2026-12-26T10:30:00.000Z');
      expect(fetched?.slug).toBe('full-feature-post');
      expect(fetched?.category).toBe('tech');
      expect(fetched?.tags).toEqual(['cms', 'nextjs']);
      expect(fetched?.cover).toBe('media-123');
      expect(fetched?.author).toBe('user-1');
      expect(fetched?.reviewers).toEqual(['user-2', 'user-3']);
      expect(fetched?.meta).toEqual(payload.meta);
      expect(fetched?.links).toEqual(payload.links);
      expect(fetched?.layout).toEqual(payload.layout);
      expect(fetched?.status).toBe('published');

      // Nullable fields
      const minimal = await adapter.create('articles', {
        title: 'Minimal Post',
        slug: 'minimal-post',
        summary: null,
        rating: null,
        featured: false,
        status: 'draft',
      });
      const minimalFetched = await adapter.findById('articles', minimal.id);
      expect(minimalFetched?.summary ?? null).toBeNull();
      expect(minimalFetched?.rating ?? null).toBeNull();
      expect(minimalFetched?.featured).toBe(false);
    });

    it('supports findOne matching a WhereClause and returning null when unmatched', async () => {
      const created = await adapter.create('articles', {
        title: 'Unique Finder',
        slug: 'unique-finder',
        category: 'guide',
      });

      const found = await adapter.findOne('articles', {
        slug: { equals: 'unique-finder' },
      });
      expect(found?.id).toBe(created.id);

      const missing = await adapter.findOne('articles', {
        slug: { equals: 'does-not-exist' },
      });
      expect(missing).toBeNull();
    });

    it('supports partial update preserving untouched fields and createdAt', async () => {
      const created = await adapter.create('articles', {
        title: 'Original Title',
        summary: 'Keep me',
        slug: 'original-title',
        views: 5,
        status: 'draft',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      const updated = await adapter.update('articles', created.id, {
        title: 'Updated Title',
        views: 15,
        updatedAt: '2026-06-01T12:00:00.000Z',
      });

      expect(updated).not.toBeNull();
      expect(updated?.id).toBe(created.id);
      expect(updated?.title).toBe('Updated Title');
      expect(updated?.summary).toBe('Keep me');
      expect(updated?.views).toBe(15);
      expect(updated?.status).toBe('draft');
      expect(updated?.createdAt).toBe('2026-01-01T00:00:00.000Z');
      expect(updated?.updatedAt).toBe('2026-06-01T12:00:00.000Z');

      const missing = await adapter.update('articles', 'nonexistent-id', {
        title: 'Nope',
      });
      expect(missing).toBeNull();
    });

    it('supports delete returning true when found and false when missing', async () => {
      const created = await adapter.create('articles', {
        title: 'To Delete',
        slug: 'to-delete',
      });

      expect(await adapter.delete('articles', created.id)).toBe(true);
      expect(await adapter.findById('articles', created.id)).toBeNull();
      expect(await adapter.delete('articles', created.id)).toBe(false);
    });

    it('evaluates all 12 where operators, nested and/or, and JSON dot-path filtering', async () => {
      await adapter.create('articles', {
        title: 'Alpha Guide',
        slug: 'alpha-guide',
        summary: 'Intro to SQL',
        views: 10,
        category: 'guide',
        tags: ['cms', 'sql'],
        meta: { tier: 'free', priority: 1 },
        status: 'published',
      });
      await adapter.create('articles', {
        title: 'Beta News',
        slug: 'beta-news',
        summary: null,
        views: 50,
        category: 'news',
        tags: ['nextjs'],
        meta: { tier: 'pro', priority: 2 },
        status: 'published',
      });
      await adapter.create('articles', {
        title: 'Gamma Tech',
        slug: 'gamma-tech',
        summary: 'Deep dive into Next.js',
        views: 100,
        category: 'tech',
        tags: ['cms', 'nextjs'],
        meta: { tier: 'enterprise', priority: 3 },
        status: 'draft',
      });

      const querySlugs = async (where: Parameters<typeof adapter.find>[1]['where']) => {
        const res = await adapter.find<BaseDocument>('articles', {
          where,
          sort: [{ field: 'slug', direction: 'asc' }],
          page: 1,
          limit: 20,
        });
        return res.docs.map((d) => d.slug);
      };

      expect(await querySlugs({ category: { equals: 'tech' } })).toEqual([
        'gamma-tech',
      ]);
      expect(await querySlugs({ category: { not_equals: 'news' } })).toEqual([
        'alpha-guide',
        'gamma-tech',
      ]);
      expect(await querySlugs({ title: { contains: 'beta' } })).toEqual([
        'beta-news',
      ]);
      expect(await querySlugs({ tags: { contains: 'cms' } })).toEqual([
        'alpha-guide',
        'gamma-tech',
      ]);
      expect(await querySlugs({ title: { starts_with: 'alpha' } })).toEqual([
        'alpha-guide',
      ]);
      expect(await querySlugs({ title: { ends_with: 'tech' } })).toEqual([
        'gamma-tech',
      ]);
      expect(
        await querySlugs({ category: { in: ['guide', 'tech'] } }),
      ).toEqual(['alpha-guide', 'gamma-tech']);
      expect(await querySlugs({ category: { in: [] } })).toEqual([]);
      expect(
        await querySlugs({ category: { not_in: ['news'] } }),
      ).toEqual(['alpha-guide', 'gamma-tech']);
      expect(await querySlugs({ category: { not_in: [] } })).toEqual([
        'alpha-guide',
        'beta-news',
        'gamma-tech',
      ]);
      // not_equals & not_in should also include rows where the column is NULL
      expect(await querySlugs({ summary: { not_equals: 'Intro to SQL' } })).toEqual([
        'beta-news',
        'gamma-tech',
      ]);
      expect(await querySlugs({ summary: { not_in: ['Intro to SQL'] } })).toEqual([
        'beta-news',
        'gamma-tech',
      ]);
      expect(await querySlugs({ views: { gt: 10 } })).toEqual([
        'beta-news',
        'gamma-tech',
      ]);
      expect(await querySlugs({ views: { gte: 50 } })).toEqual([
        'beta-news',
        'gamma-tech',
      ]);
      expect(await querySlugs({ views: { lt: 100 } })).toEqual([
        'alpha-guide',
        'beta-news',
      ]);
      expect(await querySlugs({ views: { lte: 50 } })).toEqual([
        'alpha-guide',
        'beta-news',
      ]);
      expect(await querySlugs({ summary: { exists: false } })).toEqual([
        'beta-news',
      ]);
      expect(await querySlugs({ summary: { exists: true } })).toEqual([
        'alpha-guide',
        'gamma-tech',
      ]);
      expect(await querySlugs({ 'meta.tier': { equals: 'pro' } })).toEqual([
        'beta-news',
      ]);
      expect(
        await querySlugs({
          and: [
            { status: { equals: 'published' } },
            {
              or: [{ views: { gte: 50 } }, { category: { equals: 'guide' } }],
            },
          ],
        }),
      ).toEqual(['alpha-guide', 'beta-news']);
    });

    it('supports case-insensitive search across text fields', async () => {
      await adapter.create('articles', {
        title: 'Building Headless CMS',
        slug: 'building-headless-cms',
        summary: 'Architecture notes',
      });
      await adapter.create('articles', {
        title: 'Unrelated Post',
        slug: 'unrelated-post',
        summary: 'Covers Drizzle ORM tips',
      });

      const res1 = await adapter.find('articles', {
        search: 'headless',
        sort: [{ field: 'slug', direction: 'asc' }],
        page: 1,
        limit: 10,
      });
      expect(res1.totalDocs).toBe(1);
      expect(res1.docs[0]?.slug).toBe('building-headless-cms');

      const res2 = await adapter.find('articles', {
        search: 'DRIZZLE',
        sort: [{ field: 'slug', direction: 'asc' }],
        page: 1,
        limit: 10,
      });
      expect(res2.totalDocs).toBe(1);
      expect(res2.docs[0]?.slug).toBe('unrelated-post');
    });

    it('supports multi-field sort and pagination metadata', async () => {
      await adapter.create('articles', {
        title: 'C',
        slug: 'c',
        category: 'tech',
        views: 10,
      });
      await adapter.create('articles', {
        title: 'A',
        slug: 'a',
        category: 'tech',
        views: 30,
      });
      await adapter.create('articles', {
        title: 'B',
        slug: 'b',
        category: 'news',
        views: 20,
      });
      await adapter.create('articles', {
        title: 'D',
        slug: 'd',
        category: 'news',
        views: 50,
      });

      const page1 = await adapter.find('articles', {
        sort: [
          { field: 'category', direction: 'asc' },
          { field: 'views', direction: 'desc' },
        ],
        page: 1,
        limit: 2,
      });
      expect(page1.totalDocs).toBe(4);
      expect(page1.totalPages).toBe(2);
      expect(page1.page).toBe(1);
      expect(page1.hasNextPage).toBe(true);
      expect(page1.hasPrevPage).toBe(false);
      expect(page1.docs.map((d) => d.slug)).toEqual(['d', 'b']);

      const page2 = await adapter.find('articles', {
        sort: [
          { field: 'category', direction: 'asc' },
          { field: 'views', direction: 'desc' },
        ],
        page: 2,
        limit: 2,
      });
      expect(page2.hasNextPage).toBe(false);
      expect(page2.hasPrevPage).toBe(true);
      expect(page2.docs.map((d) => d.slug)).toEqual(['a', 'c']);
    });

    it('supports count with and without where filter', async () => {
      await adapter.create('articles', {
        title: 'One',
        slug: 'one',
        status: 'published',
      });
      await adapter.create('articles', {
        title: 'Two',
        slug: 'two',
        status: 'draft',
      });
      await adapter.create('articles', {
        title: 'Three',
        slug: 'three',
        status: 'published',
      });

      expect(await adapter.count('articles')).toBe(3);
      expect(
        await adapter.count('articles', { status: { equals: 'published' } }),
      ).toBe(2);
      expect(
        await adapter.count('articles', { status: { equals: 'draft' } }),
      ).toBe(1);
    });

    it('supports getGlobal and updateGlobal with partial merge', async () => {
      const initial = await adapter.getGlobal('site_settings');
      expect(initial).toBeNull();

      const created = await adapter.updateGlobal('site_settings', {
        siteName: 'RVCMS',
        tagline: 'Headless Next.js CMS',
      });
      expect(created.siteName).toBe('RVCMS');
      expect(created.tagline).toBe('Headless Next.js CMS');
      expect(created.updatedAt).toBeTruthy();

      const updated = await adapter.updateGlobal('site_settings', {
        maintenanceMode: true,
      });
      expect(updated.siteName).toBe('RVCMS');
      expect(updated.tagline).toBe('Headless Next.js CMS');
      expect(updated.maintenanceMode).toBe(true);

      const readBack = await adapter.getGlobal('site_settings');
      expect(readBack?.siteName).toBe('RVCMS');
      expect(readBack?.maintenanceMode).toBe(true);
    });

    it('commits transactions on success and rolls back on error', async () => {
      await adapter.create('articles', {
        title: 'Baseline',
        slug: 'baseline',
      });

      await adapter.transaction(async (tx) => {
        await tx.create('articles', {
          title: 'Committed',
          slug: 'committed',
        });
      });
      expect(await adapter.count('articles')).toBe(2);

      let thrown = false;
      try {
        await adapter.transaction(async (tx) => {
          await tx.create('articles', {
            title: 'Should Rollback',
            slug: 'should-rollback',
          });
          throw new Error('Force rollback');
        });
      } catch {
        thrown = true;
      }

      expect(thrown).toBe(true);
      expect(await adapter.count('articles')).toBe(2);
      expect(
        await adapter.findOne('articles', {
          slug: { equals: 'should-rollback' },
        }),
      ).toBeNull();
    });

    it('works end-to-end with createRVCMS (auto-slug, hooks, row-level access, globals)', async () => {
      const cms = createRVCMS({
        db: adapter,
        collections: schema.collections.filter((c) => !c.system),
        globals: schema.globals,
      });
      await cms.init();

      const adminReq = {
        user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
      };
      const editor1Req = {
        user: { id: 'editor-1', email: 'e1@rvcms.dev', role: 'editor' },
      };
      const editor2Req = {
        user: { id: 'editor-2', email: 'e2@rvcms.dev', role: 'editor' },
      };

      const n1 = await cms.create(
        'notes',
        { title: '  Editor One Note  ', ownerId: 'editor-1' },
        { req: editor1Req },
      );
      await cms.create(
        'notes',
        { title: 'Editor Two Note', ownerId: 'editor-2' },
        { req: editor2Req },
      );

      expect(n1.title).toBe('Editor One Note');
      expect(n1.slug).toBe('editor-one-note');
      expect(n1.hydrated).toBe(true);

      const e1List = await cms.find('notes', {}, { req: editor1Req });
      expect(e1List.totalDocs).toBe(1);
      expect(e1List.docs[0]?.id).toBe(n1.id);

      const adminList = await cms.find('notes', {}, { req: adminReq });
      expect(adminList.totalDocs).toBe(2);

      const updatedGlobal = await cms.updateGlobal(
        'site_settings',
        { siteName: 'RVCMS Contract' },
        { req: adminReq },
      );
      expect(updatedGlobal.siteName).toBe('RVCMS Contract');
    });
  });
}
