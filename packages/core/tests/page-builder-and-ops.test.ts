import { describe, expect, it } from 'vitest';
import {
  ConsoleEmailAdapter,
  createRVCMS,
  field,
  ForbiddenError,
  MemoryDatabaseAdapter,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', name: 'Admin', role: 'admin' },
};

const editorReq: RequestContext = {
  user: { id: 'editor-1', email: 'editor@rvcms.dev', name: 'Editor', role: 'editor' },
};

const viewerReq: RequestContext = {
  user: { id: 'viewer-1', email: 'viewer@rvcms.dev', name: 'Viewer', role: 'viewer' },
};

describe('page builder blocks, editorial notes, diagnostics, and full backup/restore', () => {
  it('supports dynamic array and blocks content types with validation', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [],
    });
    await cms.init();

    await cms.createContentType(
      {
        slug: 'pages',
        label: 'Page',
        pluralLabel: 'Pages',
        drafts: true,
        publicRead: true,
        fields: [
          { name: 'title', label: 'Title', type: 'text', required: true },
          { name: 'slug', label: 'Slug', type: 'slug', from: 'title', unique: true },
          {
            name: 'sections',
            label: 'Sections',
            type: 'blocks',
            blocks: [
              {
                type: 'hero',
                label: 'Hero',
                fields: [
                  { name: 'headline', label: 'Headline', type: 'text', required: true },
                ],
              },
              {
                type: 'features',
                label: 'Features',
                fields: [
                  {
                    name: 'items',
                    label: 'Items',
                    type: 'array',
                    fields: [
                      { name: 'title', label: 'Title', type: 'text', required: true },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { req: adminReq },
    );

    const page = await cms.create(
      'pages',
      {
        title: 'Landing Home',
        status: 'published',
        sections: [
          { blockType: 'hero', headline: 'Welcome to rvcms' },
          { blockType: 'features', items: [{ title: 'Fast' }, { title: 'Flexible' }] },
        ],
      },
      { req: adminReq },
    );

    expect(page.slug).toBe('landing-home');
    expect(Array.isArray(page.sections)).toBe(true);
    expect((page.sections as unknown[]).length).toBe(2);

    await cms.close();
  });

  it('manages editorial notes with author/admin delete enforcement', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true },
        },
      ],
    });
    await cms.init();

    const post = await cms.create('posts', { title: 'Draft Post' }, { req: adminReq });

    const note = await cms.addDocumentComment(
      'posts',
      post.id,
      'Please add a stronger headline.',
      { req: editorReq },
    );
    expect(note.resolved).toBe(false);
    expect(note.authorId).toBe('editor-1');

    const list = await cms.listDocumentComments('posts', post.id, { req: viewerReq });
    expect(list.totalDocs).toBe(1);

    // Viewer cannot delete editor's note
    await expect(
      cms.deleteDocumentComment('posts', post.id, note.id, { req: viewerReq }),
    ).rejects.toThrow(ForbiddenError);

    // Toggle resolved
    const resolved = await cms.toggleDocumentCommentResolved(
      'posts',
      post.id,
      note.id,
      true,
      { req: editorReq },
    );
    expect(resolved.resolved).toBe(true);

    // Author can delete own note
    const deleted = await cms.deleteDocumentComment('posts', post.id, note.id, {
      req: editorReq,
    });
    expect(deleted).toBe(true);

    await cms.close();
  });

  it('exports diagnostics + credential-free backup and restores cleanly into a fresh CMS', async () => {
    const cms1 = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      email: new ConsoleEmailAdapter({ silent: true }),
      collections: [
        { slug: 'posts', fields: [field.text('title', { required: true })] },
      ],
      globals: [
        { slug: 'site', fields: [field.text('siteName')] },
      ],
    });
    await cms1.init();

    await cms1.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'password123',
      name: 'Admin',
    });
    await cms1.auth.createApiKey({ name: 'Secret Key', role: 'admin' });

    await cms1.create('posts', { title: 'First Article' }, { req: adminReq });
    await cms1.updateGlobal('site', { siteName: 'Acme Corp' }, { req: adminReq });
    await cms1.createContentType(
      {
        slug: 'faqs',
        label: 'FAQ',
        fields: [
          { name: 'question', type: 'text', required: true },
          { name: 'answer', type: 'textarea', required: true },
        ],
      },
      { req: adminReq },
    );
    await cms1.create(
      'faqs',
      { question: 'How?', answer: 'Easily.' },
      { req: adminReq },
    );
    await cms1.create(
      'forms',
      {
        name: 'Contact',
        slug: 'contact',
        active: true,
        fields: [{ id: '1', name: 'email', label: 'Email', type: 'email', required: true }],
      },
      { req: adminReq },
    );
    await cms1.create(
      'redirects',
      {
        fromPath: '/old',
        toUrl: '/new',
        statusCode: '301',
        active: true,
        hitCount: 0,
      },
      { req: adminReq },
    );
    await cms1.db.create('media', {
      filename: 'hero.png',
      key: 'hero.png',
      url: '/api/cms/media/file/hero.png',
      mimeType: 'image/png',
      size: 2048,
      storageProvider: 'local',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Diagnostics
    const diag = await cms1.getSystemDiagnostics({ req: adminReq });
    expect(diag.db.dialect).toBe('memory');
    expect(diag.totalMediaBytes).toBe(2048);
    expect(diag.email?.verified).toBe(true);
    expect(diag.counts.collections.find((c) => c.slug === 'posts')?.count).toBe(1);
    expect(diag.counts.collections.find((c) => c.slug === 'faqs')?.dynamic).toBe(true);

    // Export backup (must NOT include users, sessions, api_keys)
    const backup = await cms1.exportFullBackup({ req: adminReq });
    expect(backup.version).toBe('1.0');
    expect('users' in backup).toBe(false);
    expect('api_keys' in backup).toBe(false);
    expect('sessions' in backup).toBe(false);
    expect(backup.contentTypes.length).toBe(1);
    expect(backup.collections.faqs?.length).toBe(1);
    expect(backup.forms.length).toBe(1);
    expect(backup.redirects.length).toBe(1);

    // Restore into a completely fresh CMS instance
    const cms2 = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        { slug: 'posts', fields: [field.text('title', { required: true })] },
      ],
      globals: [
        { slug: 'site', fields: [field.text('siteName')] },
      ],
    });
    await cms2.init();

    const dryRes = await cms2.restoreFullBackup(backup, {
      req: adminReq,
      dryRun: true,
    });
    expect(dryRes.dryRun).toBe(true);
    expect(dryRes.contentTypesCreated).toBe(1);
    expect(dryRes.documentsCreated).toBe(2);
    expect(cms2.config.collectionMap.has('faqs')).toBe(false);

    const realRes = await cms2.restoreFullBackup(backup, { req: adminReq });
    expect(realRes.errors).toEqual([]);
    expect(realRes.contentTypesCreated).toBe(1);
    expect(realRes.documentsCreated).toBe(2);
    expect(realRes.globalsUpdated).toBe(1);
    expect(realRes.formsRestored).toBe(1);
    expect(realRes.redirectsRestored).toBe(1);

    expect(cms2.config.collectionMap.has('faqs')).toBe(true);
    const faqs = await cms2.find('faqs', {}, { req: adminReq });
    expect(faqs.totalDocs).toBe(1);
    const site = await cms2.getGlobal('site', { req: adminReq });
    expect(site.siteName).toBe('Acme Corp');

    await cms1.close();
    await cms2.close();
  });
});
