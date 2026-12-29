import { describe, expect, it } from 'vitest';
import {
  ConsoleEmailAdapter,
  createRVCMS,
  field,
  ForbiddenError,
  MemoryDatabaseAdapter,
  normalizeRedirectPath,
  UnauthorizedError,
  ValidationError,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

const editorReq: RequestContext = {
  user: { id: 'editor-1', email: 'editor@rvcms.dev', role: 'editor' },
};

const viewerReq: RequestContext = {
  user: { id: 'viewer-1', email: 'viewer@rvcms.dev', role: 'viewer' },
};

describe('menu sync, forms builder, and URL redirects', () => {
  it('syncs missing schema items into an existing admin menu without clobbering custom order', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        { slug: 'posts', fields: [field.text('title', { required: true })] },
        { slug: 'projects', pluralLabel: 'Projects', fields: [field.text('name', { required: true })] },
      ],
    });
    await cms.init();

    const menu = await cms.create(
      'menus',
      {
        name: 'Custom Sidebar',
        slug: 'admin-sidebar',
        location: 'admin',
        active: true,
        items: [
          {
            id: 'grp-collections',
            label: 'Collections',
            type: 'group',
            order: 0,
            visibility: 'authenticated',
            children: [
              {
                id: 'c-posts',
                label: 'My Articles',
                type: 'collection',
                target: 'posts',
                order: 0,
                visibility: 'authenticated',
              },
            ],
          },
          {
            id: 'custom-link',
            label: 'Docs',
            type: 'custom',
            target: 'https://example.com',
            order: 1,
            visibility: 'authenticated',
          },
        ],
      },
      { req: adminReq },
    );

    const firstSync = await cms.syncMenuWithSchema(menu.id, { req: adminReq });
    expect(firstSync.added).toContain('Projects');
    expect(firstSync.added).toContain('Forms');
    expect(firstSync.added).toContain('Redirects');
    expect(firstSync.added).toContain('API Explorer');

    const syncedItems = firstSync.menu.items as Array<{
      id: string;
      label: string;
      children?: Array<{ target?: string; label: string }>;
    }>;
    const colGroup = syncedItems.find((g) => g.id === 'grp-collections');
    // Custom label preserved at index 0
    expect(colGroup?.children?.[0]?.label).toBe('My Articles');
    expect(colGroup?.children?.some((c) => c.target === 'projects')).toBe(true);
    // Custom link untouched
    expect(syncedItems.some((i) => i.id === 'custom-link')).toBe(true);

    // Second sync is idempotent
    const secondSync = await cms.syncMenuWithSchema(menu.id, { req: adminReq });
    expect(secondSync.added).toEqual([]);

    await cms.close();
  });

  it('validates dynamic forms, filters honeypot spam, strips unknown keys, and sends email alerts', async () => {
    const email = new ConsoleEmailAdapter({ silent: true });
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      email,
      collections: [],
    });
    await cms.init();

    const form = await cms.create(
      'forms',
      {
        name: 'Contact Us',
        slug: 'contact-us',
        active: true,
        submitLabel: 'Send',
        successMessage: 'Got it!',
        notifyEmail: 'team@rvcms.dev',
        honeypotField: '_hp',
        fields: [
          { id: 'f1', name: 'name', label: 'Name', type: 'text', required: true },
          { id: 'f2', name: 'email', label: 'Email', type: 'email', required: true },
          { id: 'f3', name: 'age', label: 'Age', type: 'number', required: false },
          {
            id: 'f4',
            name: 'topic',
            label: 'Topic',
            type: 'select',
            required: true,
            options: ['Sales', 'Support'],
          },
          { id: 'f5', name: 'agree', label: 'Agree', type: 'checkbox', required: true },
        ],
      },
      { req: adminReq },
    );

    const publicDef = await cms.getPublicForm('contact-us');
    expect(publicDef.slug).toBe('contact-us');
    expect('notifyEmail' in publicDef).toBe(false);

    // Validation failures
    await expect(
      cms.submitForm('contact-us', {
        name: 'Alice',
        email: 'not-an-email',
        age: 'abc',
        topic: 'Invalid',
        agree: false,
      }),
    ).rejects.toThrow(ValidationError);

    // Honeypot silently accepted without storing submission
    const spamRes = await cms.submitForm('contact-us', {
      name: 'Bot',
      email: 'bot@spam.test',
      _hp: 'http://spam.link',
    });
    expect(spamRes.ok).toBe(true);
    expect(spamRes.spamFiltered).toBe(true);
    expect(spamRes.id).toBeNull();

    // Valid submission strips unknown fields and notifies SMTP
    const okRes = await cms.submitForm(
      'contact-us',
      {
        name: 'Alice',
        email: 'alice@example.com',
        age: '30',
        topic: 'Sales',
        agree: true,
        injectedField: 'should-be-stripped',
      },
      { ipAddress: '127.0.0.1', userAgent: 'vitest' },
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.id).toBeTruthy();
    expect(okRes.message).toBe('Got it!');

    const subs = await cms.find(
      'form_submissions',
      { where: { formId: { equals: form.id } } },
      { req: adminReq },
    );
    expect(subs.totalDocs).toBe(1);
    const savedData = subs.docs[0]?.data as Record<string, unknown>;
    expect(savedData).toEqual({
      name: 'Alice',
      email: 'alice@example.com',
      age: 30,
      topic: 'Sales',
      agree: true,
    });
    expect('injectedField' in savedData).toBe(false);
    expect(email.sent.length).toBe(1);
    expect(email.sent[0]?.to).toBe('team@rvcms.dev');

    // Dynamic role permissions for forms & redirects
    await cms.ensureDefaultRoles();
    expect(await cms.hasSystemPermission(editorReq, 'forms')).toBe(true);
    expect(await cms.hasSystemPermission(editorReq, 'redirects')).toBe(true);
    expect(await cms.hasSystemPermission(viewerReq, 'forms')).toBe(false);
    expect(await cms.hasSystemPermission(viewerReq, 'redirects')).toBe(false);
    await expect(
      cms.find('forms', {}, { req: viewerReq }),
    ).rejects.toThrow(ForbiddenError);

    await cms.close();
  });

  it('normalizes and resolves active 301/302 redirects with hit tracking', async () => {
    expect(normalizeRedirectPath('old-page/?ref=1#top')).toBe('/old-page');
    expect(normalizeRedirectPath('//a///b/')).toBe('/a/b');
    expect(normalizeRedirectPath('/')).toBe('/');

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [],
    });
    await cms.init();

    const active = await cms.create(
      'redirects',
      {
        fromPath: '/old-blog',
        toUrl: '/posts/new-blog',
        statusCode: '301',
        active: true,
        hitCount: 0,
      },
      { req: adminReq },
    );
    await cms.create(
      'redirects',
      {
        fromPath: '/paused',
        toUrl: '/target',
        statusCode: '302',
        active: false,
        hitCount: 0,
      },
      { req: adminReq },
    );

    const miss = await cms.resolveRedirect('/paused');
    expect(miss).toEqual({ matched: false });

    const preview = await cms.resolveRedirect('/old-blog/?foo=bar', {
      trackHit: false,
    });
    expect(preview).toEqual({
      matched: true,
      id: active.id,
      fromPath: '/old-blog',
      toUrl: '/posts/new-blog',
      statusCode: 301,
    });
    const afterPreview = await cms.findById('redirects', active.id, {
      req: adminReq,
    });
    expect(afterPreview?.hitCount).toBe(0);

    const live = await cms.resolveRedirect('old-blog/');
    expect(live.matched).toBe(true);
    const afterLive = await cms.findById('redirects', active.id, {
      req: adminReq,
    });
    expect(afterLive?.hitCount).toBe(1);

    await cms.close();
  });

  it('performs permission-aware global search across collections and media', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          pluralLabel: 'Posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true },
        },
        {
          slug: 'secrets',
          pluralLabel: 'Secrets',
          fields: [field.text('title', { required: true })],
          access: { read: ({ req }) => req.user?.role === 'admin' },
        },
      ],
    });
    await cms.init();

    await cms.create(
      'posts',
      { title: 'Alpha Launch Guide' },
      { req: adminReq },
    );
    await cms.create(
      'secrets',
      { title: 'Alpha Internal Plan' },
      { req: adminReq },
    );
    await cms.db.create('media', {
      filename: 'alpha-banner.png',
      key: 'alpha-banner.png',
      url: '/api/cms/media/file/alpha-banner.png',
      mimeType: 'image/png',
      size: 1024,
      storageProvider: 'local',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await expect(
      cms.globalSearch('alpha', { req: { user: null } }),
    ).rejects.toThrow(UnauthorizedError);

    const adminHits = await cms.globalSearch('alpha', { req: adminReq });
    expect(adminHits.map((h) => h.collection).sort()).toEqual([
      'media',
      'posts',
      'secrets',
    ]);

    const viewerHits = await cms.globalSearch('alpha', { req: viewerReq });
    expect(viewerHits.map((h) => h.collection).sort()).toEqual([
      'media',
      'posts',
    ]);

    await cms.close();
  });

  it('blocks reserved system route slugs on root-level /:slug collections', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'pages',
          admin: { previewPath: '/:slug' },
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', unique: true }),
          ],
        },
        {
          slug: 'articles',
          admin: { previewPath: '/posts/:slug' },
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', unique: true }),
          ],
        },
      ],
    });
    await cms.init();

    await expect(
      cms.create('pages', { title: 'Admin', slug: 'admin' }, { req: adminReq }),
    ).rejects.toThrow(ValidationError);
    await expect(
      cms.create('pages', { title: 'API', slug: 'API' }, { req: adminReq }),
    ).rejects.toThrow(ValidationError);
    await expect(
      cms.create('pages', { title: 'Posts', slug: 'posts' }, { req: adminReq }),
    ).rejects.toThrow(ValidationError);

    const about = await cms.create(
      'pages',
      { title: 'About Us', slug: 'about' },
      { req: adminReq },
    );
    await expect(
      cms.update('pages', about.id, { slug: 'admin' }, { req: adminReq }),
    ).rejects.toThrow(ValidationError);

    // Non-root previewPath collections are allowed to use "api"
    const article = await cms.create(
      'articles',
      { title: 'API Guide', slug: 'api' },
      { req: adminReq },
    );
    expect(article.slug).toBe('api');

    await cms.close();
  });
});
