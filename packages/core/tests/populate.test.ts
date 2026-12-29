import { describe, expect, it } from 'vitest';
import {
  MemoryDatabaseAdapter,
  createRVCMS,
  field,
} from '../src/index.js';

describe('Auto-populate relations & media', () => {
  it('batches relation and media population for find and findById (single & multiple)', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'categories',
          drafts: false,
          access: { read: () => true },
          fields: [field.text('name', { required: true })],
        },
        {
          slug: 'tags',
          drafts: false,
          access: { read: () => true },
          fields: [field.text('label', { required: true })],
        },
        {
          slug: 'posts',
          access: { read: () => true },
          fields: [
            field.text('title', { required: true }),
            field.media('cover'),
            field.relation('category', { relationTo: 'categories' }),
            field.relation('tags', { relationTo: 'tags', multiple: true }),
          ],
        },
      ],
    });

    await cms.init();
    const adminReq = { user: null, overrideAccess: true };

    const cat = await cms.create('categories', { name: 'Engineering' }, { req: adminReq });
    const t1 = await cms.create('tags', { label: 'Next.js' }, { req: adminReq });
    const t2 = await cms.create('tags', { label: 'SQL' }, { req: adminReq });
    const media = await cms.create(
      'media',
      {
        filename: 'cover.png',
        key: '2026/12/cover.png',
        url: '/api/cms/media/file/2026/12/cover.png',
        mimeType: 'image/png',
        size: 1024,
        storageProvider: 'local',
      },
      { req: adminReq },
    );

    const post = await cms.create(
      'posts',
      {
        title: 'Auto Populate Demo',
        cover: media.id,
        category: cat.id,
        tags: [t1.id, t2.id],
      },
      { req: adminReq },
    );

    // Without populate -> raw IDs
    const unpopulated = await cms.findById('posts', post.id, { req: { user: null } });
    expect(unpopulated?.category).toBe(cat.id);
    expect(unpopulated?.cover).toBe(media.id);

    // With selective populate
    const list = await cms.find(
      'posts',
      { populate: ['cover', 'category'] },
      { req: { user: null } },
    );
    expect((list.docs[0]?.cover as { url?: string })?.url).toBe(
      '/api/cms/media/file/2026/12/cover.png',
    );
    expect((list.docs[0]?.category as { name?: string })?.name).toBe('Engineering');
    expect(list.docs[0]?.tags).toEqual([t1.id, t2.id]);

    // With populate: true on findById
    const full = await cms.findById('posts', post.id, {
      req: { user: null },
      populate: true,
    });
    expect((full?.tags as Array<{ label?: string }>).map((t) => t.label)).toEqual([
      'Next.js',
      'SQL',
    ]);
  });
});
