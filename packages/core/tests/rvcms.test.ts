import { describe, expect, it } from 'vitest';
import {
  ForbiddenError,
  MemoryDatabaseAdapter,
  NotFoundError,
  UnauthorizedError,
  createRVCMS,
  field,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

const editorReq: RequestContext = {
  user: { id: 'editor-1', email: 'editor@rvcms.dev', role: 'editor' },
};

const editor2Req: RequestContext = {
  user: { id: 'editor-2', email: 'editor2@rvcms.dev', role: 'editor' },
};

const anonReq: RequestContext = {
  user: null,
};

describe('RVCMS core engine', () => {
  it('supports full CRUD, auto-slug, search, sorting, pagination, and count', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', required: true }),
            field.number('views', { integer: true, defaultValue: 0 }),
          ],
          access: {
            read: () => true,
            create: ({ req }) => Boolean(req.user),
            update: ({ req }) => Boolean(req.user),
            delete: ({ req }) => req.user?.role === 'admin',
          },
        },
      ],
    });

    await cms.init();

    const p1 = await cms.create(
      'posts',
      { title: 'Café & Next.js Guide!', views: 10 },
      { req: adminReq },
    );
    const p2 = await cms.create(
      'posts',
      { title: 'Ant Design Multi-Theme', views: 50, status: 'published' },
      { req: adminReq },
    );
    await cms.create(
      'posts',
      { title: 'S3 Storage Adapter', views: 30, status: 'published' },
      { req: adminReq },
    );

    expect(p1.slug).toBe('cafe-next-js-guide');
    expect(p1.status).toBe('draft');
    expect(p1.createdAt).toBeTruthy();

    const published = await cms.find(
      'posts',
      { status: 'published', sort: '-views', limit: 1, page: 1 },
      { req: anonReq },
    );
    expect(published.totalDocs).toBe(2);
    expect(published.totalPages).toBe(2);
    expect(published.hasNextPage).toBe(true);
    expect(published.docs[0]?.id).toBe(p2.id);

    const searched = await cms.find(
      'posts',
      { search: 'storage' },
      { req: anonReq },
    );
    expect(searched.totalDocs).toBe(1);
    expect(searched.docs[0]?.slug).toBe('s3-storage-adapter');

    const updated = await cms.update(
      'posts',
      p1.id,
      { views: 99, status: 'published' },
      { req: adminReq },
    );
    expect(updated.views).toBe(99);
    expect(updated.status).toBe('published');

    expect(await cms.count('posts', undefined, { req: anonReq })).toBe(3);

    const found = await cms.findById('posts', p1.id, { req: anonReq });
    expect(found?.views).toBe(99);

    expect(await cms.delete('posts', p1.id, { req: adminReq })).toBe(true);
    expect(await cms.findById('posts', p1.id, { req: anonReq })).toBeNull();
    await expect(
      cms.delete('posts', p1.id, { req: adminReq }),
    ).rejects.toThrow(NotFoundError);

    await cms.close();
  });

  it('runs lifecycle hooks in exact order and preserves mutations', async () => {
    const order: string[] = [];

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'notes',
          fields: [field.text('title', { required: true })],
          hooks: {
            beforeValidate: [
              ({ data }) => {
                order.push('beforeValidate');
                return { ...data, title: String(data.title).trim() };
              },
            ],
            beforeChange: [
              ({ data }) => {
                order.push('beforeChange');
                return { ...data, title: `[Saved] ${String(data.title)}` };
              },
            ],
            afterChange: [
              ({ data }) => {
                order.push('afterChange');
                return data;
              },
            ],
            afterRead: [
              ({ data }) => {
                order.push('afterRead');
                return { ...data, computed: true };
              },
            ],
            beforeDelete: [
              () => {
                order.push('beforeDelete');
              },
            ],
            afterDelete: [
              () => {
                order.push('afterDelete');
              },
            ],
          },
        },
      ],
    });

    await cms.init();

    const doc = await cms.create(
      'notes',
      { title: '  My Note  ' },
      { req: { user: null, overrideAccess: true } },
    );

    expect(doc.title).toBe('[Saved] My Note');
    expect(doc.computed).toBe(true);
    expect(order).toEqual([
      'beforeValidate',
      'beforeChange',
      'afterChange',
      'afterRead',
    ]);

    order.length = 0;
    await cms.delete('notes', doc.id, { req: { user: null, overrideAccess: true } });
    expect(order).toEqual(['beforeDelete', 'afterDelete']);
  });

  it('enforces auth, RBAC, overrideAccess, and row-level WhereClause access', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'tasks',
          fields: [
            field.text('title', { required: true }),
            field.text('ownerId', { required: true }),
          ],
          access: {
            read: ({ req }) => {
              if (!req.user) return false;
              if (req.user.role === 'admin') return true;
              return { ownerId: { equals: req.user.id } };
            },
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
        },
      ],
    });

    await cms.init();

    // Default create access requires authenticated user
    await expect(
      cms.create('tasks', { title: 'Anon', ownerId: 'x' }, { req: anonReq }),
    ).rejects.toThrow(UnauthorizedError);

    const t1 = await cms.create(
      'tasks',
      { title: 'Editor 1 task', ownerId: 'editor-1' },
      { req: editorReq },
    );
    const t2 = await cms.create(
      'tasks',
      { title: 'Editor 2 task', ownerId: 'editor-2' },
      { req: editor2Req },
    );

    // Row-level read filtering
    const editor1List = await cms.find('tasks', {}, { req: editorReq });
    expect(editor1List.totalDocs).toBe(1);
    expect(editor1List.docs[0]?.id).toBe(t1.id);

    await expect(
      cms.findById('tasks', t2.id, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      cms.update('tasks', t2.id, { title: 'Hijack' }, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      cms.delete('tasks', t2.id, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    // Admin and overrideAccess can see all
    expect((await cms.find('tasks', {}, { req: adminReq })).totalDocs).toBe(2);
    expect(
      (await cms.find('tasks', {}, { req: { user: null, overrideAccess: true } }))
        .totalDocs,
    ).toBe(2);
  });

  it('supports globals with validation and hooks', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      globals: [
        {
          slug: 'site_settings',
          fields: [field.text('siteName', { required: true, minLength: 2 })],
          access: {
            read: () => true,
            update: ({ req }) => req.user?.role === 'admin',
          },
          hooks: {
            afterRead: [
              ({ data }) => ({ ...data, badge: 'live' }),
            ],
          },
        },
      ],
    });

    await cms.init();

    await expect(
      cms.updateGlobal('site_settings', { siteName: 'Nope' }, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    const updated = await cms.updateGlobal(
      'site_settings',
      { siteName: 'RVCMS Docs' },
      { req: adminReq },
    );
    expect(updated.siteName).toBe('RVCMS Docs');
    expect(updated.badge).toBe('live');

    const read = await cms.getGlobal('site_settings', { req: anonReq });
    expect(read.siteName).toBe('RVCMS Docs');
    expect(read.badge).toBe('live');
  });

  it('rolls back MemoryDatabaseAdapter transactions on error', async () => {
    const db = new MemoryDatabaseAdapter();
    await db.create('items', { name: 'Initial' });

    await expect(
      db.transaction(async (tx) => {
        await tx.create('items', { name: 'Should Rollback' });
        expect(await tx.count('items')).toBe(2);
        throw new Error('Boom');
      }),
    ).rejects.toThrow('Boom');

    expect(await db.count('items')).toBe(1);
  });

  it('persists active admin theme in database and rejects unknown presets', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    await cms.init();

    expect(await cms.getActiveTheme()).toBe('light');
    expect(await cms.setActiveTheme('dark')).toBe('dark');
    expect(await cms.getActiveTheme()).toBe('dark');

    await expect(cms.setActiveTheme('nonexistent')).rejects.toThrow();
  });
});
