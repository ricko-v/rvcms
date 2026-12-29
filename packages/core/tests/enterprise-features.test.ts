import { describe, expect, it } from 'vitest';
import {
  MemoryDatabaseAdapter,
  createRVCMS,
  field,
  verifyWebhookSignature,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

describe('enterprise features: i18n, scheduled publishing, dynamic webhooks', () => {
  it('supports multi-locale fields, partial locale updates, fallback, locale=all, and localized populate', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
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
          slug: 'categories',
          drafts: false,
          fields: [field.text('name', { required: true, localized: true })],
          access: { read: () => true, create: () => true, update: () => true },
        },
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true, localized: true }),
            field.slug('slug', { from: 'title', required: true }),
            field.relation('category', { relationTo: 'categories' }),
          ],
          access: { read: () => true, create: () => true, update: () => true },
        },
      ],
    });

    await cms.init();

    const cat = await cms.create(
      'categories',
      { name: { en: 'Guides', id: 'Panduan' } },
      { req: adminReq, locale: 'all' },
    );

    const post = await cms.create(
      'posts',
      { title: 'Hello World', category: cat.id },
      { req: adminReq, locale: 'en' },
    );
    expect(post.slug).toBe('hello-world');

    // Before ID translation is added, fallback returns EN
    const fallbackId = await cms.findById('posts', post.id, {
      req: adminReq,
      locale: 'id',
    });
    expect(fallbackId?.title).toBe('Hello World');

    // Single-locale PATCH preserves EN while adding ID
    await cms.update(
      'posts',
      post.id,
      { title: 'Halo Dunia' },
      { req: adminReq, locale: 'id' },
    );

    const enDoc = await cms.findById('posts', post.id, {
      req: adminReq,
      locale: 'en',
      populate: ['category'],
    });
    expect(enDoc?.title).toBe('Hello World');
    expect((enDoc?.category as { name?: string })?.name).toBe('Guides');

    const idDoc = await cms.findById('posts', post.id, {
      req: adminReq,
      locale: 'id',
      populate: ['category'],
    });
    expect(idDoc?.title).toBe('Halo Dunia');
    expect((idDoc?.category as { name?: string })?.name).toBe('Panduan');

    const allDoc = await cms.findById('posts', post.id, {
      req: adminReq,
      locale: 'all',
    });
    expect(allDoc?.title).toEqual({ en: 'Hello World', id: 'Halo Dunia' });

    await cms.close();
  });

  it('publishes due scheduled drafts while leaving future drafts untouched', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true, create: () => true, update: () => true },
        },
      ],
    });

    await cms.init();

    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 3_600_000).toISOString();

    const duePost = await cms.create(
      'posts',
      { title: 'Due Now', status: 'draft', scheduledPublishAt: pastIso },
      { req: adminReq },
    );
    const futurePost = await cms.create(
      'posts',
      { title: 'Later', status: 'draft', scheduledPublishAt: futureIso },
      { req: adminReq },
    );

    const result = await cms.publishDueScheduled({ req: adminReq });
    expect(result.published).toEqual([{ collection: 'posts', id: duePost.id }]);

    const refreshedDue = await cms.findById('posts', duePost.id, {
      req: adminReq,
    });
    expect(refreshedDue?.status).toBe('published');
    expect(refreshedDue?.scheduledPublishAt ?? null).toBeNull();

    const refreshedFuture = await cms.findById('posts', futurePost.id, {
      req: adminReq,
    });
    expect(refreshedFuture?.status).toBe('draft');
    expect(refreshedFuture?.scheduledPublishAt).toBe(futureIso);

    await cms.close();
  });

  it('dispatches dynamic HMAC-SHA256 webhooks from DB and supports testWebhook', async () => {
    const deliveries: Array<{
      url: string;
      event: string;
      sig: string;
      body: string;
    }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      deliveries.push({
        url: String(input),
        event: headers['X-RVCMS-Event'] ?? '',
        sig: headers['X-RVCMS-Signature'] ?? '',
        body: typeof init?.body === 'string' ? init.body : '',
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      webhookFetch: mockFetch,
      collections: [
        {
          slug: 'posts',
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

    const hook = await cms.create(
      'webhooks',
      {
        name: 'Deploy Hook',
        url: 'https://hooks.example/cms',
        secret: 'top-secret',
        active: true,
        events: ['create', 'publish'],
        collections: ['posts'],
      },
      { req: adminReq },
    );

    const post = await cms.create(
      'posts',
      { title: 'Webhook Post' },
      { req: adminReq },
    );
    await cms.update(
      'posts',
      post.id,
      { status: 'published' },
      { req: adminReq },
    );
    // Delete should NOT fire (not in events list)
    await cms.delete('posts', post.id, { req: adminReq });

    expect(deliveries.map((d) => d.event)).toEqual([
      'collection.create',
      'collection.publish',
    ]);
    for (const d of deliveries) {
      expect(verifyWebhookSignature(d.body, d.sig, 'top-secret')).toBe(true);
    }

    const ping = await cms.testWebhook(hook.id, { req: adminReq });
    expect(ping).toEqual({ ok: true, status: 200, error: undefined });
    expect(deliveries[2]?.event).toBe('webhook.ping');

    const updatedHook = await cms.findById('webhooks', hook.id, {
      req: adminReq,
    });
    expect(updatedHook?.lastStatus).toBe(200);
    expect(updatedHook?.lastTriggeredAt).toBeTruthy();

    await cms.close();
  });
});
