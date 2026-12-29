import { MemoryDatabaseAdapter, createRVCMS, field } from '@rvcms/core';
import { describe, expect, it } from 'vitest';
import {
  createGlobalRevalidateHooks,
  createRevalidateHooks,
} from '../src/hooks/revalidation.js';

describe('Next.js revalidation hooks', () => {
  it('revalidates static and dynamic paths/tags on create, update, and delete', async () => {
    const paths: string[] = [];
    const tags: Array<{ tag: string; profile?: string }> = [];

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', required: true }),
          ],
          hooks: createRevalidateHooks({
            paths: (doc) => ['/', `/posts/${String(doc.slug ?? '')}`],
            tags: ['posts'],
            onlyPublished: true,
            revalidatePathImpl: (p) => paths.push(p),
            revalidateTagImpl: (t, profile) => tags.push({ tag: t, profile }),
          }),
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          fields: [field.text('siteName')],
          hooks: createGlobalRevalidateHooks({
            paths: ['/'],
            tags: ['site_settings'],
            revalidatePathImpl: (p) => paths.push(p),
            revalidateTagImpl: (t, profile) => tags.push({ tag: t, profile }),
          }),
        },
      ],
    });

    await cms.init();
    const req = { user: null, overrideAccess: true };

    // Draft create skipped when onlyPublished: true
    const draft = await cms.create(
      'posts',
      { title: 'Draft Post', status: 'draft' },
      { req },
    );
    expect(paths).toEqual([]);
    expect(tags).toEqual([]);

    // Publishing triggers revalidation
    await cms.update('posts', draft.id, { status: 'published' }, { req });
    expect(paths).toEqual(['/', '/posts/draft-post']);
    expect(tags).toEqual([{ tag: 'posts', profile: 'max' }]);

    paths.length = 0;
    tags.length = 0;

    // Delete always triggers revalidation
    await cms.delete('posts', draft.id, { req });
    expect(paths).toEqual(['/', '/posts/draft-post']);
    expect(tags).toEqual([{ tag: 'posts', profile: 'max' }]);

    paths.length = 0;
    tags.length = 0;

    // Global update triggers revalidation
    await cms.updateGlobal('site_settings', { siteName: 'RVCMS' }, { req });
    expect(paths).toEqual(['/']);
    expect(tags).toEqual([{ tag: 'site_settings', profile: 'max' }]);
  });
});
