import { describe, expect, it } from 'vitest';
import {
  ForbiddenError,
  MemoryDatabaseAdapter,
  NotFoundError,
  createRVCMS,
  field,
  generateOpenApiSpec,
  resolveConfig,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

const editorReq: RequestContext = {
  user: { id: 'editor-1', email: 'editor@rvcms.dev', role: 'editor' },
};

const anonReq: RequestContext = { user: null };

describe('production features: softDelete, audit logs, OpenAPI', () => {
  it('supports soft delete, trash filtering, populate exclusion, restore, and permanent delete', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'categories',
          drafts: false,
          softDelete: true,
          fields: [field.text('name', { required: true })],
          access: {
            read: () => true,
            create: ({ req }) => Boolean(req.user),
            update: ({ req }) => Boolean(req.user),
            delete: ({ req }) => req.user?.role === 'admin',
          },
        },
        {
          slug: 'posts',
          softDelete: true,
          fields: [
            field.text('title', { required: true }),
            field.relation('category', { relationTo: 'categories' }),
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

    const cat = await cms.create('categories', { name: 'Tech' }, { req: adminReq });
    const post = await cms.create(
      'posts',
      { title: 'Draft Post', category: cat.id },
      { req: adminReq },
    );

    // Soft-delete category -> populate should not resolve it
    await cms.delete('categories', cat.id, { req: adminReq });
    const populatedPost = await cms.findById('posts', post.id, {
      req: anonReq,
      populate: ['category'],
    });
    expect(populatedPost?.category).toBe(cat.id);

    // Restore category -> populate resolves it again
    await cms.restore('categories', cat.id, { req: adminReq });
    const repopulated = await cms.findById('posts', post.id, {
      req: anonReq,
      populate: ['category'],
    });
    expect((repopulated?.category as { name?: string })?.name).toBe('Tech');

    // Soft-delete post
    await cms.delete('posts', post.id, { req: adminReq });
    expect((await cms.find('posts', {}, { req: anonReq })).totalDocs).toBe(0);
    expect(await cms.count('posts', undefined, { req: anonReq })).toBe(0);
    expect(await cms.findById('posts', post.id, { req: anonReq })).toBeNull();

    // Update on trashed doc throws NotFoundError
    await expect(
      cms.update('posts', post.id, { title: 'Nope' }, { req: adminReq }),
    ).rejects.toThrow(NotFoundError);

    // Trash / includeDeleted queries return the soft-deleted doc
    const trash = await cms.find('posts', { onlyDeleted: true }, { req: adminReq });
    expect(trash.totalDocs).toBe(1);
    expect(trash.docs[0]?.deletedAt).toBeTruthy();

    const all = await cms.find('posts', { includeDeleted: true }, { req: adminReq });
    expect(all.totalDocs).toBe(1);
    expect(
      await cms.count('posts', undefined, { req: adminReq, includeDeleted: true }),
    ).toBe(1);

    // Restore post
    const restored = await cms.restore('posts', post.id, { req: adminReq });
    expect(restored.deletedAt).toBeNull();
    expect((await cms.find('posts', {}, { req: anonReq })).totalDocs).toBe(1);

    // Permanent delete removes it completely
    await cms.delete('posts', post.id, { req: adminReq, force: true });
    expect(
      (await cms.find('posts', { includeDeleted: true }, { req: adminReq }))
        .totalDocs,
    ).toBe(0);

    await cms.close();
  });

  it('records audit trail across content, global, theme, and auth actions (admin-only read)', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          softDelete: true,
          fields: [field.text('title', { required: true })],
          access: {
            read: () => true,
            create: ({ req }) => Boolean(req.user),
            update: ({ req }) => Boolean(req.user),
            delete: ({ req }) => req.user?.role === 'admin',
          },
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          fields: [field.text('siteName')],
          access: {
            read: () => true,
            update: ({ req }) => req.user?.role === 'admin',
          },
        },
      ],
    });

    await cms.init();

    const setup = await cms.auth.setupFirstAdmin({
      email: 'owner@rvcms.dev',
      password: 'password123',
      name: 'Owner',
    });
    await cms.auth.login({
      email: 'owner@rvcms.dev',
      password: 'password123',
    });
    const keyRes = await cms.auth.createApiKey({
      name: 'CLI Key',
      role: 'viewer',
    });
    await cms.auth.revokeApiKey(String(keyRes.apiKey.id));

    const post = await cms.create('posts', { title: 'Audit Me' }, { req: adminReq });
    await cms.update('posts', post.id, { title: 'Audit Me v2' }, { req: adminReq });
    await cms.update('posts', post.id, { status: 'published' }, { req: adminReq });
    await cms.delete('posts', post.id, { req: adminReq });
    await cms.restore('posts', post.id, { req: adminReq });
    await cms.delete('posts', post.id, { req: adminReq, force: true });
    await cms.updateGlobal('site_settings', { siteName: 'RVCMS' }, { req: adminReq });
    await cms.setActiveTheme('dark', adminReq);

    // Editor cannot read audit_logs
    await expect(
      cms.find('audit_logs', {}, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    const logs = await cms.find('audit_logs', { limit: 100 }, { req: adminReq });
    const actions = logs.docs.map((d) => String(d.action));

    expect(actions).toContain('setup');
    expect(actions).toContain('login');
    expect(actions).toContain('api_key_create');
    expect(actions).toContain('api_key_revoke');
    expect(actions).toContain('create');
    expect(actions).toContain('update');
    expect(actions).toContain('publish');
    expect(actions).toContain('delete');
    expect(actions).toContain('restore');
    expect(actions).toContain('global_update');
    expect(actions).toContain('theme_change');
    expect(setup.user.email).toBe('owner@rvcms.dev');

    await cms.close();
  });

  it('generates a valid OpenAPI 3.1.0 specification from ResolvedSchema', () => {
    const schema = resolveConfig({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          label: 'Post',
          pluralLabel: 'Posts',
          softDelete: true,
          fields: [
            field.text('title', { required: true }),
            field.number('views', { integer: true, min: 0 }),
            field.select('level', {
              options: [
                { label: 'Beginner', value: 'beginner' },
                { label: 'Pro', value: 'pro' },
              ],
            }),
            field.blocks('body', {
              blocks: [
                {
                  type: 'hero',
                  fields: [field.text('heading', { required: true })],
                },
              ],
            }),
          ],
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          label: 'Site Settings',
          fields: [field.text('siteName', { required: true })],
        },
      ],
    });

    const spec = generateOpenApiSpec(schema, {
      title: 'Test CMS API',
      serverUrl: 'http://localhost:3000/api/cms',
    }) as {
      openapi: string;
      info: { title: string };
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('Test CMS API');
    expect(spec.paths['/collections/posts']).toBeDefined();
    expect(spec.paths['/collections/posts/{id}']).toBeDefined();
    expect(spec.paths['/collections/posts/{id}/restore']).toBeDefined();
    expect(spec.paths['/globals/site_settings']).toBeDefined();
    expect(spec.paths['/activity']).toBeDefined();
    expect(spec.paths['/openapi.json']).toBeDefined();
    expect(spec.components.schemas.PostsDoc).toBeDefined();
    expect(spec.components.schemas.PostsCreateInput).toBeDefined();
    expect(spec.components.schemas.SiteSettingsGlobal).toBeDefined();
  });
});
