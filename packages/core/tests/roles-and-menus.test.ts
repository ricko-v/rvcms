import { describe, expect, it } from 'vitest';
import {
  ForbiddenError,
  MemoryDatabaseAdapter,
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

const marketingReq: RequestContext = {
  user: { id: 'mkt-1', email: 'mkt@rvcms.dev', role: 'marketing' },
};

const viewerReq: RequestContext = {
  user: { id: 'viewer-1', email: 'viewer@rvcms.dev', role: 'viewer' },
};

const anonReq: RequestContext = { user: null };

describe('dynamic roles & permission matrix + dynamic menus', () => {
  it('enforces custom roles from DB and overrides code access when configured', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: {
            read: () => true,
            create: ({ req }) =>
              req.user?.role === 'admin' || req.user?.role === 'editor',
            update: ({ req }) =>
              req.user?.role === 'admin' || req.user?.role === 'editor',
            delete: ({ req }) => req.user?.role === 'admin',
          },
        },
        {
          slug: 'secret_notes',
          fields: [field.text('body', { required: true })],
          access: {
            read: ({ req }) => req.user?.role === 'admin',
            create: ({ req }) => req.user?.role === 'admin',
          },
        },
      ],
    });

    await cms.init();

    // Seed built-in roles
    const seeded = await cms.ensureDefaultRoles();
    expect(seeded.map((r) => r.slug)).toEqual(['admin', 'editor', 'viewer']);

    // Create custom role 'marketing'
    await cms.create(
      'roles',
      {
        name: 'Marketing',
        slug: 'marketing',
        permissions: {
          collections: {
            posts: { read: true, create: true, update: true, delete: false },
            secret_notes: { read: false, create: false },
          },
          system: {
            menus: true,
            users: false,
            media: true,
          },
        },
      },
      { req: adminReq },
    );

    // Marketing can create & update posts, cannot delete
    const post = await cms.create(
      'posts',
      { title: 'Campaign Launch' },
      { req: marketingReq },
    );
    await cms.update(
      'posts',
      post.id,
      { title: 'Campaign Launch v2' },
      { req: marketingReq },
    );
    await expect(
      cms.delete('posts', post.id, { req: marketingReq }),
    ).rejects.toThrow(ForbiddenError);

    // System permission checks
    expect(await cms.hasSystemPermission(marketingReq, 'menus')).toBe(true);
    expect(await cms.hasSystemPermission(marketingReq, 'users')).toBe(false);

    // Revoking posts.create on built-in 'editor' role blocks editor dynamically
    const editorRole = await cms.getRoleBySlug('editor');
    await cms.update(
      'roles',
      editorRole!.id,
      {
        permissions: {
          collections: {
            posts: { read: true, create: false, update: true, delete: false },
          },
        },
      },
      { req: adminReq },
    );
    await expect(
      cms.create('posts', { title: 'Blocked Editor' }, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    const perms = await cms.getUserPermissions(marketingReq);
    expect(perms.collections.posts).toEqual({
      read: true,
      create: true,
      update: true,
      delete: false,
    });
    expect(perms.collections.secret_notes?.read).toBe(false);
    expect(perms.system.menus).toBe(true);
    expect(perms.system.users).toBe(false);

    await cms.close();
  });

  it('filters dynamic admin and frontend menus by visibility, roles, and collection read access', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true },
        },
        {
          slug: 'internal_docs',
          fields: [field.text('title', { required: true })],
          access: {
            read: ({ req }) =>
              req.user?.role === 'admin' || req.user?.role === 'marketing',
          },
        },
      ],
    });

    await cms.init();

    await cms.create(
      'roles',
      {
        name: 'Marketing',
        slug: 'marketing',
        permissions: {
          collections: {
            posts: { read: true },
            internal_docs: { read: true },
          },
          system: {
            menus: true,
            users: false,
          },
        },
      },
      { req: adminReq },
    );

    await cms.create(
      'menus',
      {
        name: 'Main Navbar',
        slug: 'main-navbar',
        location: 'frontend',
        active: true,
        items: [
          { id: 'home', label: 'Home', type: 'custom', target: '/', visibility: 'public', order: 0 },
          { id: 'portal', label: 'Portal', type: 'custom', target: '/admin', visibility: 'authenticated', order: 1 },
          { id: 'mkt', label: 'Campaigns', type: 'custom', target: '/campaigns', visibility: 'roles', roles: ['marketing'], order: 2 },
        ],
      },
      { req: adminReq },
    );

    await cms.create(
      'menus',
      {
        name: 'Admin Sidebar',
        slug: 'admin-sidebar',
        location: 'admin',
        active: true,
        items: [
          {
            id: 'grp-content',
            label: 'Content',
            type: 'group',
            order: 0,
            visibility: 'authenticated',
            children: [
              { id: 'c-posts', label: 'Posts', type: 'collection', target: 'posts', order: 0, visibility: 'authenticated' },
              { id: 'c-int', label: 'Internal', type: 'collection', target: 'internal_docs', order: 1, visibility: 'authenticated' },
            ],
          },
          {
            id: 'grp-admin-only',
            label: 'Admin Only',
            type: 'group',
            order: 1,
            visibility: 'authenticated',
            children: [
              { id: 's-users', label: 'Users', type: 'system', target: '/users', order: 0, visibility: 'authenticated' },
            ],
          },
          {
            id: 'grp-mkt',
            label: 'Marketing Tools',
            type: 'group',
            order: 2,
            visibility: 'authenticated',
            children: [
              { id: 's-menus', label: 'Menus', type: 'system', target: '/menus', order: 0, visibility: 'authenticated' },
            ],
          },
        ],
      },
      { req: adminReq },
    );

    // Frontend filtering
    const anonFe = await cms.getAccessibleMenus({ location: 'frontend', req: anonReq });
    expect(anonFe[0]?.items.map((i) => i.id)).toEqual(['home']);

    const viewerFe = await cms.getAccessibleMenus({ location: 'frontend', req: viewerReq });
    expect(viewerFe[0]?.items.map((i) => i.id)).toEqual(['home', 'portal']);

    const mktFe = await cms.getAccessibleMenus({ location: 'frontend', req: marketingReq });
    expect(mktFe[0]?.items.map((i) => i.id)).toEqual(['home', 'portal', 'mkt']);

    // Admin sidebar filtering (empty groups are stripped automatically)
    const viewerAdmin = await cms.getAccessibleMenus({ location: 'admin', req: viewerReq });
    expect(viewerAdmin[0]?.items.map((g) => g.id)).toEqual(['grp-content']);
    expect(viewerAdmin[0]?.items[0]?.children?.map((c) => c.id)).toEqual(['c-posts']);

    const mktAdmin = await cms.getAccessibleMenus({ location: 'admin', req: marketingReq });
    expect(mktAdmin[0]?.items.map((g) => g.id)).toEqual(['grp-content', 'grp-mkt']);
    expect(mktAdmin[0]?.items[0]?.children?.map((c) => c.id)).toEqual(['c-posts', 'c-int']);

    const superAdmin = await cms.getAccessibleMenus({ location: 'admin', req: adminReq });
    expect(superAdmin[0]?.items.map((g) => g.id)).toEqual(['grp-content', 'grp-admin-only', 'grp-mkt']);

    await cms.close();
  });
});
