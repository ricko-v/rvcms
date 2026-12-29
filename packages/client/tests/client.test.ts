import { createRVCMS, field } from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';
import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { afterEach, describe, expect, it } from 'vitest';
import { createRVCMSClient, RVCMSClientError } from '../src/index.js';

interface TestSchema {
  collections: {
    authors: {
      name: string;
    };
    posts: {
      title: string;
      slug: string;
      author?: string | { id: string; name: string };
    };
  };
  globals: {
    site: {
      siteName: string;
    };
  };
}

async function setup() {
  const cms = createRVCMS({
    db: sqliteAdapter({ url: ':memory:' }),
    localization: {
      locales: [
        { code: 'en', label: 'English' },
        { code: 'id', label: 'Indonesian' },
      ],
      defaultLocale: 'en',
      fallback: true,
    },
    collections: [
      {
        slug: 'authors',
        label: 'Author',
        drafts: false,
        access: {
          read: () => true,
        },
        fields: [field.text('name', { required: true })],
      },
      {
        slug: 'posts',
        label: 'Post',
        drafts: true,
        softDelete: true,
        versions: true,
        access: {
          read: () => true,
        },
        fields: [
          field.text('title', { required: true, localized: true }),
          field.slug('slug', { from: 'title', unique: true }),
          field.relation('author', { relationTo: 'authors' }),
        ],
      },
    ],
    globals: [
      {
        slug: 'site',
        label: 'Site',
        access: { read: () => true },
        fields: [
          field.text('siteName', { localized: true }),
        ],
      },
    ],
  });

  await cms.init();
  await cms.auth.setupFirstAdmin({
    email: 'admin@example.com',
    password: 'password123',
    name: 'Admin',
  });
  const { rawKey } = await cms.auth.createApiKey({
    name: 'SDK Test Key',
    role: 'admin',
  });

  const handlers = createRVCMSRouteHandlers(() => cms);
  const customFetch: typeof globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const rest = url.pathname.replace(/^\/api\/cms\/?/, '');
    const slug = rest ? rest.split('/') : [];
    const method = req.method.toUpperCase() as keyof typeof handlers;
    return handlers[method](req, { params: { slug } });
  };

  const client = createRVCMSClient<TestSchema>({
    baseUrl: 'http://localhost:3000/api/cms',
    apiKey: rawKey,
    fetch: customFetch,
  });

  const publicClient = createRVCMSClient<TestSchema>({
    baseUrl: 'http://localhost:3000/api/cms',
    fetch: customFetch,
  });

  return { cms, client, publicClient };
}

describe('@rvcms/client', () => {
  let activeCms: Awaited<ReturnType<typeof setup>>['cms'] | null = null;

  afterEach(async () => {
    if (activeCms) {
      await activeCms.close();
      activeCms = null;
    }
  });

  it('supports health, schema, openapi, menus, globals, and full collection lifecycle', async () => {
    const { cms, client, publicClient } = await setup();
    activeCms = cms;

    const health = await client.health();
    expect(health.ok).toBe(true);
    expect(health.db).toBe('sqlite');

    const schema = await client.schema();
    expect(Array.isArray(schema.collections)).toBe(true);

    const spec = await client.openapi();
    expect(spec.openapi).toBe('3.1.0');

    // Seed default menus as admin and resolve via SDK
    await cms.seedDefaultMenus({
      req: { user: { id: 'admin', email: 'a@b.c', role: 'admin' }, overrideAccess: true },
    });
    const publicMenus = await publicClient.menus.resolve({ location: 'frontend' });
    expect(publicMenus.menus.length).toBe(1);
    expect(publicMenus.menus[0]?.slug).toBe('main-navbar');
    expect(publicMenus.menus[0]?.items.some((i) => i.target === '/')).toBe(true);
    expect(publicMenus.menus[0]?.items.some((i) => i.target === '/admin')).toBe(false);

    // Globals with localization
    await client.global('site').update({ siteName: 'Hello EN' }, { locale: 'en' });
    await client.global('site').update({ siteName: 'Halo ID' }, { locale: 'id' });
    const siteEn = await publicClient.global('site').get({ locale: 'en' });
    const siteId = await publicClient.global('site').get({ locale: 'id' });
    expect(siteEn.siteName).toBe('Hello EN');
    expect(siteId.siteName).toBe('Halo ID');

    // Create author + localized post with relation
    const author = await client.collection('authors').create({ name: 'Jane Doe' });
    const post = await client.collection('posts').create(
      {
        title: 'First Post',
        author: author.id,
        status: 'published',
      },
      { locale: 'en' },
    );
    expect(post.slug).toBe('first-post');

    await client.collection('posts').update(post.id, { title: 'Post Pertama' }, { locale: 'id' });

    const populated = await client
      .collection('posts')
      .findById(post.id, { populate: ['author'], locale: 'id' });
    expect(populated.title).toBe('Post Pertama');
    expect(typeof populated.author === 'object' && populated.author?.name).toBe('Jane Doe');

    const listed = await client.collection('posts').find({
      status: 'published',
      populate: ['author'],
      limit: 10,
      page: 1,
    });
    expect(listed.totalDocs).toBe(1);

    // Revisions
    const revs = await client.collection('posts').revisions(post.id);
    expect(revs.docs.length).toBeGreaterThanOrEqual(2);
    const oldest = revs.docs[revs.docs.length - 1]!;
    await client.collection('posts').restoreRevision(post.id, oldest.id);
    const restoredEn = await client.collection('posts').findById(post.id, { locale: 'en' });
    expect(restoredEn.title).toBe('First Post');

    // Duplicate
    const copy = await client.collection('posts').duplicate(post.id);
    expect(copy.id).not.toBe(post.id);
    expect(copy.slug).toBe('first-post-copy');

    // Soft delete, restore, and permanent delete
    const delRes = await client.collection('posts').delete(post.id);
    expect(delRes.deleted).toBe(true);
    const activeOnly = await client.collection('posts').find({ includeDeleted: false });
    expect(activeOnly.docs.some((d) => d.id === post.id)).toBe(false);

    const restored = await client.collection('posts').restore(post.id);
    expect(restored.deletedAt ?? null).toBeNull();

    const forceDel = await client.collection('posts').delete(post.id, { force: true });
    expect(forceDel.deleted).toBe(true);

    // Public forms via SDK
    await cms.create(
      'forms',
      {
        name: 'Newsletter',
        slug: 'newsletter',
        active: true,
        submitLabel: 'Subscribe',
        successMessage: 'Welcome aboard!',
        honeypotField: '_hp',
        fields: [
          { id: 'email', name: 'email', label: 'Email', type: 'email', required: true },
        ],
      },
      { req: { user: { id: 'admin', email: 'a@b.c', role: 'admin' }, overrideAccess: true } },
    );
    const pubForm = await publicClient.forms.get('newsletter');
    expect(pubForm.slug).toBe('newsletter');
    expect(pubForm.submitLabel).toBe('Subscribe');

    await expect(
      publicClient.forms.submit('newsletter', { email: 'bad' }),
    ).rejects.toMatchObject({ name: 'RVCMSClientError', status: 400 });

    const spam = await publicClient.forms.submit('newsletter', {
      email: 'bot@test.com',
      _hp: 'spam',
    });
    expect(spam.spamFiltered).toBe(true);

    const submitted = await publicClient.forms.submit('newsletter', {
      email: 'reader@example.com',
    });
    expect(submitted.ok).toBe(true);
    expect(submitted.message).toBe('Welcome aboard!');

    // Redirects via SDK
    await cms.create(
      'redirects',
      {
        fromPath: '/legacy',
        toUrl: '/posts/first-post',
        statusCode: '301',
        active: true,
        hitCount: 0,
      },
      { req: { user: { id: 'admin', email: 'a@b.c', role: 'admin' }, overrideAccess: true } },
    );
    const redirectHit = await publicClient.redirects.resolve('/legacy/', {
      trackHit: true,
    });
    expect(redirectHit).toMatchObject({
      matched: true,
      fromPath: '/legacy',
      toUrl: '/posts/first-post',
      statusCode: 301,
    });
    const redirectMiss = await publicClient.redirects.resolve('/no-match');
    expect(redirectMiss).toEqual({ matched: false });
  });

  it('throws typed RVCMSClientError on 400, 401, and 404 responses', async () => {
    const { cms, client, publicClient } = await setup();
    activeCms = cms;

    await expect(
      publicClient.collection('posts').create({ title: 'Unauthorized' }),
    ).rejects.toMatchObject({
      name: 'RVCMSClientError',
      status: 401,
    });

    await expect(
      client.collection('posts').findById('does-not-exist'),
    ).rejects.toMatchObject({
      name: 'RVCMSClientError',
      status: 404,
    });

    try {
      await client.collection('posts').create({} as { title: string });
      expect.fail('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(RVCMSClientError);
      const clientErr = err as RVCMSClientError;
      expect(clientErr.status).toBe(400);
      expect(Array.isArray(clientErr.issues)).toBe(true);
    }
  });
});
