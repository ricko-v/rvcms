import {
  aiAssistantPlugin,
  consoleEmailAdapter,
  createRVCMS,
  defineConfig,
  definePlugin,
  field,
  MemoryDatabaseAdapter,
  type StorageAdapter,
} from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocalCMS, resetLocalCMS } from '../src/local.js';
import { createRVCMSRouteHandlers } from '../src/api/index.js';

function createMemoryStorage(): StorageAdapter {
  const store = new Map<string, { body: Buffer; contentType: string }>();
  return {
    name: 'memory-s3',
    provider: 's3',
    supportsPresignedUpload: true,
    async upload(input) {
      const buf =
        input.body instanceof Uint8Array
          ? Buffer.from(input.body)
          : input.body instanceof ArrayBuffer
            ? Buffer.from(new Uint8Array(input.body))
            : Buffer.alloc(0);
      store.set(input.key, { body: buf, contentType: input.contentType });
      return {
        key: input.key,
        url: `/api/cms/media/file/${input.key}`,
        size: buf.byteLength,
      };
    },
    async delete(key) {
      store.delete(key);
    },
    async exists(key) {
      return store.has(key);
    },
    async getUrl(key) {
      return `/api/cms/media/file/${key}`;
    },
    async getPresignedUploadUrl(input) {
      // Pre-seed nothing; test simulates upload via upload()
      return {
        key: input.key,
        uploadUrl: `https://mock-s3.local/${input.key}`,
        publicUrl: `/api/cms/media/file/${input.key}`,
        method: 'PUT',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      };
    },
    async getStream(key) {
      const item = store.get(key);
      if (!item) throw new Error('Missing');
      return new ReadableStream({
        start(controller) {
          controller.enqueue(item.body);
          controller.close();
        },
      });
    },
  };
}

function makeCtx(path: string) {
  return {
    params: Promise.resolve({
      slug: path.split('/').filter(Boolean),
    }),
  };
}

function extractCookiePair(setCookie: string | null): string {
  return setCookie?.split(';')[0] ?? '';
}

describe('@rvcms/next Local API & REST route handlers', () => {
  const cacheKey = '__rvcms_test_next__';

  afterEach(async () => {
    await resetLocalCMS(cacheKey);
  });

  it('caches Local CMS instance on globalThis and resets cleanly', async () => {
    let factoryCalls = 0;
    const getCMS = createLocalCMS(
      () => {
        factoryCalls++;
        return {
          db: sqliteAdapter({ url: ':memory:' }),
        };
      },
      { cacheKey },
    );

    const a = await getCMS();
    const b = await getCMS();
    expect(a).toBe(b);
    expect(factoryCalls).toBe(1);

    await resetLocalCMS(cacheKey);
    const c = await getCMS();
    expect(c).not.toBe(a);
    expect(factoryCalls).toBe(2);
  });

  it('replaces stale non-RVCMS instances cached on globalThis after HMR/rebuild', async () => {
    let closedStale = false;
    const g = globalThis as unknown as {
      __rvcmsInstances?: Map<string, Promise<unknown>>;
    };
    g.__rvcmsInstances = new Map([
      [
        cacheKey,
        Promise.resolve({
          close: async () => {
            closedStale = true;
          },
        }),
      ],
    ]);

    const getCMS = createLocalCMS(
      { db: sqliteAdapter({ url: ':memory:' }) },
      { cacheKey },
    );

    const fresh = await getCMS();
    expect(closedStale).toBe(true);
    expect(typeof fresh.getActiveTheme).toBe('function');
  });

  it('runs full HTTP CRUD, auth, API keys, globals, and media lifecycle over real SQLite', async () => {
    const storage = createMemoryStorage();
    const email = consoleEmailAdapter({ silent: true });
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        storage,
        email,
        collections: [
          {
            slug: 'categories',
            drafts: false,
            fields: [field.text('name', { required: true })],
            access: { read: () => true },
          },
          {
            slug: 'posts',
            fields: [
              field.text('title', { required: true }),
              field.slug('slug', { from: 'title', required: true, unique: true }),
              field.number('views', { integer: true, defaultValue: 0 }),
              field.relation('category', { relationTo: 'categories' }),
            ],
            access: {
              read: ({ req }) => Boolean(req.user),
              create: ({ req }) =>
                req.user?.role === 'admin' || req.user?.role === 'editor',
              update: ({ req }) =>
                req.user?.role === 'admin' || req.user?.role === 'editor',
              delete: ({ req }) => req.user?.role === 'admin',
            },
          },
        ],
        globals: [
          {
            slug: 'site_settings',
            fields: [field.text('siteName', { required: true })],
            access: {
              read: () => true,
              update: ({ req }) => req.user?.role === 'admin',
            },
          },
        ],
      },
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);

    // 1. Health & Schema
    const healthRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/health'),
      makeCtx('health'),
    );
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({
      ok: true,
      db: 'sqlite',
      storage: 's3',
      email: 'console',
    });

    const schemaRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/schema'),
      makeCtx('schema'),
    );
    const schemaData = (await schemaRes.json()) as {
      needsSetup: boolean;
      collections: Array<{ slug: string }>;
    };
    expect(schemaData.needsSetup).toBe(true);
    expect(schemaData.collections.map((c) => c.slug)).toContain('posts');

    // 2. Auth setup -> Set-Cookie -> /auth/me
    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'admin@rvcms.dev',
          password: 'password123',
          name: 'Admin',
        }),
      }),
      makeCtx('auth/setup'),
    );
    expect(setupRes.status).toBe(201);
    let cookie = extractCookiePair(setupRes.headers.get('set-cookie'));
    expect(cookie).toContain('rvcms_session=');

    const meRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/auth/me', {
        headers: { cookie },
      }),
      makeCtx('auth/me'),
    );
    expect(((await meRes.json()) as { user: { email: string } }).user.email).toBe(
      'admin@rvcms.dev',
    );

    // 3. Logout clears session, login restores it
    const logoutRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/logout', {
        method: 'POST',
        headers: { cookie },
      }),
      makeCtx('auth/logout'),
    );
    expect(logoutRes.status).toBe(200);
    const afterLogoutMe = await handlers.GET(
      new Request('http://localhost:3000/api/cms/auth/me', {
        headers: { cookie },
      }),
      makeCtx('auth/me'),
    );
    expect(((await afterLogoutMe.json()) as { user: unknown }).user).toBeNull();

    const loginRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'admin@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/login'),
    );
    expect(loginRes.status).toBe(200);
    cookie = extractCookiePair(loginRes.headers.get('set-cookie'));

    // 4. Unauthorized check
    const unauthRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/collections/posts'),
      makeCtx('collections/posts'),
    );
    expect(unauthRes.status).toBe(401);

    // 5. Collections CRUD + query params
    const createRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ title: 'Hello Next.js CMS', views: 10 }),
      }),
      makeCtx('collections/posts'),
    );
    expect(createRes.status).toBe(201);
    const createdPost = (await createRes.json()) as { id: string; slug: string };
    expect(createdPost.slug).toBe('hello-next-js-cms');

    const whereJson = encodeURIComponent(
      JSON.stringify({ views: { gte: 5 } }),
    );
    const listRes = await handlers.GET(
      new Request(
        `http://localhost:3000/api/cms/collections/posts?where=${whereJson}&search=next&sort=-views&page=1&limit=10`,
        { headers: { cookie } },
      ),
      makeCtx('collections/posts'),
    );
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { totalDocs: number };
    expect(listData.totalDocs).toBe(1);

    // Invalid JSON where returns 400
    const badWhereRes = await handlers.GET(
      new Request(
        'http://localhost:3000/api/cms/collections/posts?where={bad',
        { headers: { cookie } },
      ),
      makeCtx('collections/posts'),
    );
    expect(badWhereRes.status).toBe(400);

    const patchRes = await handlers.PATCH(
      new Request(
        `http://localhost:3000/api/cms/collections/posts/${createdPost.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ views: 99 }),
        },
      ),
      makeCtx(`collections/posts/${createdPost.id}`),
    );
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as { views: number }).views).toBe(99);

    // 6. Globals
    const patchGlobalRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/globals/site_settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ siteName: 'RVCMS Site' }),
      }),
      makeCtx('globals/site_settings'),
    );
    expect(patchGlobalRes.status).toBe(200);
    const getGlobalRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/globals/site_settings'),
      makeCtx('globals/site_settings'),
    );
    expect(((await getGlobalRes.json()) as { siteName: string }).siteName).toBe(
      'RVCMS Site',
    );

    // 7. API Keys (headless auth + revocation)
    const createKeyRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ name: 'Public Reader', role: 'viewer' }),
      }),
      makeCtx('api-keys'),
    );
    expect(createKeyRes.status).toBe(201);
    const { apiKey, rawKey } = (await createKeyRes.json()) as {
      apiKey: { id: string };
      rawKey: string;
    };

    const bearerReadRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/collections/posts', {
        headers: { Authorization: `Bearer ${rawKey}` },
      }),
      makeCtx('collections/posts'),
    );
    expect(bearerReadRes.status).toBe(200);

    // Viewer API key cannot delete post (403)
    const viewerDeleteRes = await handlers.DELETE(
      new Request(
        `http://localhost:3000/api/cms/collections/posts/${createdPost.id}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${rawKey}` },
        },
      ),
      makeCtx(`collections/posts/${createdPost.id}`),
    );
    expect(viewerDeleteRes.status).toBe(403);

    // Revoke key -> subsequent request is 401
    const revokeRes = await handlers.DELETE(
      new Request(`http://localhost:3000/api/cms/api-keys/${apiKey.id}`, {
        method: 'DELETE',
        headers: { cookie },
      }),
      makeCtx(`api-keys/${apiKey.id}`),
    );
    expect(revokeRes.status).toBe(200);
    const revokedReadRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/collections/posts', {
        headers: { Authorization: `Bearer ${rawKey}` },
      }),
      makeCtx('collections/posts'),
    );
    expect(revokedReadRes.status).toBe(401);

    // 8. Media upload -> stream file -> presign + confirm -> delete
    const formData = new FormData();
    formData.append(
      'file',
      new File(['hello-image'], 'banner.txt', { type: 'text/plain' }),
    );
    formData.append('alt', 'Banner Alt');

    const uploadRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/upload', {
        method: 'POST',
        headers: { cookie },
        body: formData,
      }),
      makeCtx('media/upload'),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: string; key: string };

    const fileRes = await handlers.GET(
      new Request(`http://localhost:3000/api/cms/media/file/${uploaded.key}`),
      makeCtx(`media/file/${uploaded.key}`),
    );
    expect(fileRes.status).toBe(200);
    expect(await fileRes.text()).toBe('hello-image');

    // Path traversal blocked
    const traversalRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/media/file/..%2Fsecret'),
      {
        params: Promise.resolve({ slug: ['media', 'file', '..', 'secret'] }),
      },
    );
    expect(traversalRes.status).toBe(400);

    // Presign + confirm flow
    const presignRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          filename: 'direct.txt',
          contentType: 'text/plain',
          size: 6,
        }),
      }),
      makeCtx('media/presign'),
    );
    expect(presignRes.status).toBe(200);
    const presigned = (await presignRes.json()) as { key: string };

    await storage.upload({
      key: presigned.key,
      body: Buffer.from('direct'),
      contentType: 'text/plain',
    });

    const confirmRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          key: presigned.key,
          filename: 'direct.txt',
          contentType: 'text/plain',
          size: 6,
        }),
      }),
      makeCtx('media/confirm'),
    );
    expect(confirmRes.status).toBe(201);

    const deleteMediaRes = await handlers.DELETE(
      new Request(`http://localhost:3000/api/cms/media/${uploaded.id}`, {
        method: 'DELETE',
        headers: { cookie },
      }),
      makeCtx(`media/${uploaded.id}`),
    );
    expect(deleteMediaRes.status).toBe(200);
    expect(await storage.exists(uploaded.key)).toBe(false);

    // 9. Admin deletes post
    const deletePostRes = await handlers.DELETE(
      new Request(
        `http://localhost:3000/api/cms/collections/posts/${createdPost.id}`,
        { method: 'DELETE', headers: { cookie } },
      ),
      makeCtx(`collections/posts/${createdPost.id}`),
    );
    expect(deletePostRes.status).toBe(200);
    const missingRes = await handlers.GET(
      new Request(
        `http://localhost:3000/api/cms/collections/posts/${createdPost.id}`,
        { headers: { cookie } },
      ),
      makeCtx(`collections/posts/${createdPost.id}`),
    );
    expect(missingRes.status).toBe(404);

    // 10. Users management + welcome email invite + self-delete guard
    const createUserRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          name: 'Editor User',
          email: 'editor@rvcms.dev',
          password: 'password123',
          role: 'editor',
          sendInvite: true,
        }),
      }),
      makeCtx('users'),
    );
    expect(createUserRes.status).toBe(201);
    const createdUserBody = (await createUserRes.json()) as {
      user: { id: string; role: string };
      inviteSent: boolean;
    };
    expect(createdUserBody.inviteSent).toBe(true);
    expect(email.sent[0]?.to).toBe('editor@rvcms.dev');

    const patchUserRes = await handlers.PATCH(
      new Request(`http://localhost:3000/api/cms/users/${createdUserBody.user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ role: 'viewer' }),
      }),
      makeCtx(`users/${createdUserBody.user.id}`),
    );
    expect(patchUserRes.status).toBe(200);
    expect(((await patchUserRes.json()) as { role: string }).role).toBe('viewer');

    const listUsersRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/users', {
        headers: { cookie },
      }),
      makeCtx('users'),
    );
    expect(listUsersRes.status).toBe(200);
    expect(((await listUsersRes.json()) as { totalDocs: number }).totalDocs).toBe(2);

    const adminMeData = (await (
      await handlers.GET(
        new Request('http://localhost:3000/api/cms/auth/me', {
          headers: { cookie },
        }),
        makeCtx('auth/me'),
      )
    ).json()) as { user: { id: string } };
    const selfDeleteRes = await handlers.DELETE(
      new Request(`http://localhost:3000/api/cms/users/${adminMeData.user.id}`, {
        method: 'DELETE',
        headers: { cookie },
      }),
      makeCtx(`users/${adminMeData.user.id}`),
    );
    expect(selfDeleteRes.status).toBe(400);

    const deleteUserRes = await handlers.DELETE(
      new Request(`http://localhost:3000/api/cms/users/${createdUserBody.user.id}`, {
        method: 'DELETE',
        headers: { cookie },
      }),
      makeCtx(`users/${createdUserBody.user.id}`),
    );
    expect(deleteUserRes.status).toBe(200);

    // 11. Email verify & send test email
    const verifyRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/email/verify', {
        headers: { cookie },
      }),
      makeCtx('email/verify'),
    );
    expect(verifyRes.status).toBe(200);
    expect(await verifyRes.json()).toEqual({
      configured: true,
      ok: true,
      provider: 'console',
      name: 'console',
    });

    const testMailRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ to: 'qa@rvcms.dev' }),
      }),
      makeCtx('email/test'),
    );
    expect(testMailRes.status).toBe(200);
    expect(((await testMailRes.json()) as { ok: boolean }).ok).toBe(true);
    expect(email.sent[1]?.to).toBe('qa@rvcms.dev');

    // 12. Theme persistence stored in SQLite database
    const unauthThemeRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: 'dark' }),
      }),
      makeCtx('theme'),
    );
    expect(unauthThemeRes.status).toBe(401);

    const badThemeRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ theme: 'does-not-exist' }),
      }),
      makeCtx('theme'),
    );
    expect(badThemeRes.status).toBe(400);

    const saveThemeRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ theme: 'dark' }),
      }),
      makeCtx('theme'),
    );
    expect(saveThemeRes.status).toBe(200);
    expect(await saveThemeRes.json()).toEqual({
      activeTheme: 'dark',
      customization: {},
    });

    const schemaAfterTheme = (await (
      await handlers.GET(
        new Request('http://localhost:3000/api/cms/schema'),
        makeCtx('schema'),
      )
    ).json()) as { admin: { theme: { defaultTheme: string } } };
    expect(schemaAfterTheme.admin.theme.defaultTheme).toBe('dark');

    // 13. /auth/me includes permissions map
    const meWithPerms = (await (
      await handlers.GET(
        new Request('http://localhost:3000/api/cms/auth/me', {
          headers: { cookie },
        }),
        makeCtx('auth/me'),
      )
    ).json()) as { permissions?: { collections: Record<string, { delete: boolean }> } };
    expect(meWithPerms.permissions?.collections.posts?.delete).toBe(true);

    // 14. ?populate=category resolves relation over REST API
    const catRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ name: 'Guides' }),
      }),
      makeCtx('collections/categories'),
    );
    const catDoc = (await catRes.json()) as { id: string };

    const popPostRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'Populated Post',
          category: catDoc.id,
        }),
      }),
      makeCtx('collections/posts'),
    );
    const popPost = (await popPostRes.json()) as { id: string };

    const popGetRes = await handlers.GET(
      new Request(
        `http://localhost:3000/api/cms/collections/posts/${popPost.id}?populate=category`,
        { headers: { cookie } },
      ),
      makeCtx(`collections/posts/${popPost.id}`),
    );
    expect(
      ((await popGetRes.json()) as { category?: { name?: string } }).category?.name,
    ).toBe('Guides');

    // 15. Forgot password (non-enumerating) & change password endpoints
    const forgotRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@rvcms.dev' }),
      }),
      makeCtx('auth/forgot-password'),
    );
    expect(forgotRes.status).toBe(200);
    const forgotBody = (await forgotRes.json()) as Record<string, unknown>;
    expect(forgotBody).toEqual({ ok: true, emailConfigured: true });
    expect('sent' in forgotBody).toBe(false);

    const unknownForgotRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nobody@rvcms.dev' }),
      }),
      makeCtx('auth/forgot-password'),
    );
    expect(unknownForgotRes.status).toBe(200);
    expect(await unknownForgotRes.json()).toEqual({
      ok: true,
      emailConfigured: true,
    });

    const changePwRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          currentPassword: 'password123',
          newPassword: 'updated-password-456',
        }),
      }),
      makeCtx('auth/change-password'),
    );
    expect(changePwRes.status).toBe(200);
  });

  it('enforces auth rate limiting, CSRF origin checks, soft delete/restore, activity log, and OpenAPI', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [
          {
            slug: 'articles',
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
      },
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS, {
      rateLimit: { loginMax: 2, loginWindowMs: 60_000 },
    });

    // Setup admin
    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'sec@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // CSRF blocks cross-origin cookie-authenticated state-changing request
    const csrfBlocked = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          Origin: 'https://evil.example',
        },
        body: JSON.stringify({ title: 'Evil' }),
      }),
      makeCtx('collections/articles'),
    );
    expect(csrfBlocked.status).toBe(403);

    // Same-origin cookie request succeeds
    const createRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ title: 'Safe Article' }),
      }),
      makeCtx('collections/articles'),
    );
    expect(createRes.status).toBe(201);
    const article = (await createRes.json()) as { id: string };

    // Bearer API key bypasses CSRF origin check
    const keyRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ name: 'Headless', role: 'admin' }),
      }),
      makeCtx('api-keys'),
    );
    const { rawKey } = (await keyRes.json()) as { rawKey: string };
    const bearerCrossOrigin = await handlers.PATCH(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${article.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${rawKey}`,
            Origin: 'https://external-client.example',
          },
          body: JSON.stringify({ title: 'Updated via Bearer' }),
        },
      ),
      makeCtx(`collections/articles/${article.id}`),
    );
    expect(bearerCrossOrigin.status).toBe(200);

    // Soft delete -> anon cannot list trash (403) -> admin lists trash -> restore -> force delete
    const softDelRes = await handlers.DELETE(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${article.id}`,
        { method: 'DELETE', headers: { cookie } },
      ),
      makeCtx(`collections/articles/${article.id}`),
    );
    expect(softDelRes.status).toBe(200);

    const anonTrash = await handlers.GET(
      new Request(
        'http://localhost:3000/api/cms/collections/articles?onlyDeleted=true',
      ),
      makeCtx('collections/articles'),
    );
    expect(anonTrash.status).toBe(403);

    const adminTrash = await handlers.GET(
      new Request(
        'http://localhost:3000/api/cms/collections/articles?onlyDeleted=true',
        { headers: { cookie } },
      ),
      makeCtx('collections/articles'),
    );
    expect(
      ((await adminTrash.json()) as { totalDocs: number }).totalDocs,
    ).toBe(1);

    const restoreRes = await handlers.POST(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${article.id}/restore`,
        { method: 'POST', headers: { cookie } },
      ),
      makeCtx(`collections/articles/${article.id}/restore`),
    );
    expect(restoreRes.status).toBe(200);

    const forceDelRes = await handlers.DELETE(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${article.id}?force=true`,
        { method: 'DELETE', headers: { cookie } },
      ),
      makeCtx(`collections/articles/${article.id}`),
    );
    expect(forceDelRes.status).toBe(200);

    // Activity log (admin-only)
    const anonActivity = await handlers.GET(
      new Request('http://localhost:3000/api/cms/activity'),
      makeCtx('activity'),
    );
    expect(anonActivity.status).toBe(401);

    const adminActivity = await handlers.GET(
      new Request('http://localhost:3000/api/cms/activity?limit=50', {
        headers: { cookie },
      }),
      makeCtx('activity'),
    );
    expect(adminActivity.status).toBe(200);
    const activityBody = (await adminActivity.json()) as {
      docs: Array<{ action: string }>;
    };
    const actions = activityBody.docs.map((d) => d.action);
    expect(actions).toContain('setup');
    expect(actions).toContain('create');
    expect(actions).toContain('restore');
    expect(actions).toContain('delete');

    // OpenAPI 3.1 endpoint
    const openApiRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/openapi.json'),
      makeCtx('openapi.json'),
    );
    expect(openApiRes.status).toBe(200);
    const spec = (await openApiRes.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.paths['/collections/articles/{id}/restore']).toBeDefined();

    // Rate limiting on POST /auth/login (max 2 attempts)
    const loginAttempt = () =>
      handlers.POST(
        new Request('http://localhost:3000/api/cms/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.10',
          },
          body: JSON.stringify({
            email: 'sec@rvcms.dev',
            password: 'wrong-password',
          }),
        }),
        makeCtx('auth/login'),
      );

    expect((await loginAttempt()).status).toBe(401);
    expect((await loginAttempt()).status).toBe(401);
    const blocked = await loginAttempt();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('supports revisions, duplicate, export (JSON/CSV), and import (JSON/CSV) over HTTP', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [
          {
            slug: 'articles',
            versions: { maxPerDoc: 10 },
            admin: { useAsTitle: 'title' },
            fields: [
              field.text('title', { required: true }),
              field.slug('slug', { from: 'title', required: true, unique: true }),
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
      },
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);

    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ed@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Create + update -> revisions -> restore
    const created = (await (
      await handlers.POST(
        new Request('http://localhost:3000/api/cms/collections/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ title: 'First Draft', views: 5 }),
        }),
        makeCtx('collections/articles'),
      )
    ).json()) as { id: string; slug: string };

    await handlers.PATCH(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${created.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ title: 'Second Edit', views: 50 }),
        },
      ),
      makeCtx(`collections/articles/${created.id}`),
    );

    const revsRes = await handlers.GET(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${created.id}/revisions`,
        { headers: { cookie } },
      ),
      makeCtx(`collections/articles/${created.id}/revisions`),
    );
    expect(revsRes.status).toBe(200);
    const revsBody = (await revsRes.json()) as {
      docs: Array<{ id: string; version: number }>;
    };
    expect(revsBody.docs.map((r) => r.version)).toEqual([2, 1]);

    const v1 = revsBody.docs.find((r) => r.version === 1)!;
    const revRestoreRes = await handlers.POST(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${created.id}/revisions/${v1.id}/restore`,
        { method: 'POST', headers: { cookie } },
      ),
      makeCtx(`collections/articles/${created.id}/revisions/${v1.id}/restore`),
    );
    expect(revRestoreRes.status).toBe(200);
    expect(((await revRestoreRes.json()) as { title: string }).title).toBe(
      'First Draft',
    );

    // Duplicate
    const dupRes = await handlers.POST(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${created.id}/duplicate`,
        { method: 'POST', headers: { cookie } },
      ),
      makeCtx(`collections/articles/${created.id}/duplicate`),
    );
    expect(dupRes.status).toBe(201);
    const dupDoc = (await dupRes.json()) as { slug: string; title: string };
    expect(dupDoc.slug).toBe('first-draft-copy');
    expect(dupDoc.title).toBe('First Draft (Copy)');

    // Export JSON & CSV
    const exportJsonRes = await handlers.GET(
      new Request(
        'http://localhost:3000/api/cms/collections/articles/export?format=json',
        { headers: { cookie } },
      ),
      makeCtx('collections/articles/export'),
    );
    expect(exportJsonRes.status).toBe(200);
    expect(exportJsonRes.headers.get('content-disposition')).toContain(
      'articles-export.json',
    );
    expect(((await exportJsonRes.json()) as { totalDocs: number }).totalDocs).toBe(2);

    const exportCsvRes = await handlers.GET(
      new Request(
        'http://localhost:3000/api/cms/collections/articles/export?format=csv',
        { headers: { cookie } },
      ),
      makeCtx('collections/articles/export'),
    );
    expect(exportCsvRes.status).toBe(200);
    expect(exportCsvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await exportCsvRes.text();
    expect(csvText).toContain('first-draft');

    // Import CSV (upsert mode)
    const importCsvRes = await handlers.POST(
      new Request(
        'http://localhost:3000/api/cms/collections/articles/import?mode=upsert',
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/csv', cookie },
          body: 'title,slug,views\nFirst Draft Upserted,first-draft,77\nImported CSV,imported-csv,12',
        },
      ),
      makeCtx('collections/articles/import'),
    );
    expect(importCsvRes.status).toBe(200);
    expect(await importCsvRes.json()).toEqual({
      created: 1,
      updated: 1,
      failed: 0,
      errors: [],
    });

    // OpenAPI includes new routes
    const spec = (await (
      await handlers.GET(
        new Request('http://localhost:3000/api/cms/openapi.json'),
        makeCtx('openapi.json'),
      )
    ).json()) as { paths: Record<string, unknown> };
    expect(spec.paths['/collections/articles/export']).toBeDefined();
    expect(spec.paths['/collections/articles/import']).toBeDefined();
    expect(spec.paths['/collections/articles/{id}/duplicate']).toBeDefined();
    expect(spec.paths['/collections/articles/{id}/revisions']).toBeDefined();
  });

  it('supports ?locale=..., POST /publish-scheduled, and /webhooks CRUD + test over HTTP', async () => {
    const receivedEvents: string[] = [];
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        webhookFetch: async (_url, init) => {
          const headers = (init?.headers ?? {}) as Record<string, string>;
          receivedEvents.push(headers['X-RVCMS-Event'] ?? '');
          return new Response('ok', { status: 200 });
        },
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
            slug: 'articles',
            fields: [field.text('title', { required: true, localized: true })],
            access: { read: () => true, create: () => true, update: () => true },
          },
        ],
      },
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);
    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'i18n@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Create webhook via HTTP
    const hookRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          name: 'Test Hook',
          url: 'https://hooks.example/test',
          secret: 'abc',
          active: true,
          events: ['create', 'publish'],
        }),
      }),
      makeCtx('webhooks'),
    );
    expect(hookRes.status).toBe(201);
    const hook = (await hookRes.json()) as { id: string };

    // Create localized scheduled draft
    const created = (await (
      await handlers.POST(
        new Request('http://localhost:3000/api/cms/collections/articles?locale=all', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            title: { en: 'Hello', id: 'Halo' },
            status: 'draft',
            scheduledPublishAt: new Date(Date.now() - 5_000).toISOString(),
          }),
        }),
        makeCtx('collections/articles'),
      )
    ).json()) as { id: string };

    const getIdRes = await handlers.GET(
      new Request(
        `http://localhost:3000/api/cms/collections/articles/${created.id}?locale=id`,
      ),
      makeCtx(`collections/articles/${created.id}`),
    );
    expect(((await getIdRes.json()) as { title: string }).title).toBe('Halo');

    // Publish scheduled
    const schedRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/publish-scheduled', {
        method: 'POST',
        headers: { cookie },
      }),
      makeCtx('publish-scheduled'),
    );
    expect(schedRes.status).toBe(200);
    expect(
      ((await schedRes.json()) as { published: Array<{ id: string }> }).published,
    ).toEqual([{ collection: 'articles', id: created.id }]);

    // Ping webhook
    const pingRes = await handlers.POST(
      new Request(`http://localhost:3000/api/cms/webhooks/${hook.id}/test`, {
        method: 'POST',
        headers: { cookie },
      }),
      makeCtx(`webhooks/${hook.id}/test`),
    );
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ ok: true, status: 200 });
    expect(receivedEvents).toContain('collection.create');
    expect(receivedEvents).toContain('collection.publish');
    expect(receivedEvents).toContain('webhook.ping');
  });

  it('supports dynamic roles, granular system permissions, and dynamic menu resolution over HTTP', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [
          {
            slug: 'posts',
            fields: [field.text('title', { required: true })],
            access: {
              read: () => true,
              create: ({ req }) => req.user?.role === 'admin',
            },
          },
        ],
      },
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);
    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'owner@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const adminCookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Auto-seed built-in roles
    const listRolesRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/roles', {
        headers: { cookie: adminCookie },
      }),
      makeCtx('roles'),
    );
    expect(listRolesRes.status).toBe(200);
    const rolesData = (await listRolesRes.json()) as {
      docs: Array<{ id: string; slug: string }>;
    };
    expect(rolesData.docs.map((r) => r.slug)).toEqual(['admin', 'editor', 'viewer']);

    // Cannot delete system admin role
    const adminRole = rolesData.docs.find((r) => r.slug === 'admin')!;
    const delAdminRes = await handlers.DELETE(
      new Request(`http://localhost:3000/api/cms/roles/${adminRole.id}`, {
        method: 'DELETE',
        headers: { cookie: adminCookie },
      }),
      makeCtx(`roles/${adminRole.id}`),
    );
    expect(delAdminRes.status).toBe(400);

    // Create custom 'author' role with posts create & menus management, but no users management
    const createRoleRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          name: 'Author',
          slug: 'author',
          permissions: {
            collections: {
              posts: { read: true, create: true, update: true, delete: false },
            },
            system: {
              menus: true,
              users: false,
            },
          },
        }),
      }),
      makeCtx('roles'),
    );
    expect(createRoleRes.status).toBe(201);

    // Create user with custom 'author' role
    const createUserRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          email: 'author@rvcms.dev',
          password: 'password123',
          role: 'author',
        }),
      }),
      makeCtx('users'),
    );
    expect(createUserRes.status).toBe(201);

    const loginRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'author@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/login'),
    );
    const authorCookie = extractCookiePair(loginRes.headers.get('set-cookie'));

    // Author can create post (via dynamic role override) and manage menus, but NOT users
    const postRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/collections/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: authorCookie },
        body: JSON.stringify({ title: 'By Custom Author' }),
      }),
      makeCtx('collections/posts'),
    );
    expect(postRes.status).toBe(201);

    const authorUsersRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/users', {
        headers: { cookie: authorCookie },
      }),
      makeCtx('users'),
    );
    expect(authorUsersRes.status).toBe(403);

    const seedRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/menus/seed-defaults', {
        method: 'POST',
        headers: { cookie: authorCookie },
      }),
      makeCtx('menus/seed-defaults'),
    );
    expect(seedRes.status).toBe(200);

    // Public resolves 'Home' and 'Posts' in frontend menu (no admin links)
    const pubMenusRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/menus/resolve?location=frontend'),
      makeCtx('menus/resolve'),
    );
    const pubMenus = (await pubMenusRes.json()) as {
      menus: Array<{ items: Array<{ label: string }> }>;
    };
    expect(pubMenus.menus[0]?.items.map((i) => i.label)).toEqual(['Home', 'Posts']);

    // Author resolves admin sidebar without Users
    const authorMenusRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/menus/resolve?location=admin', {
        headers: { cookie: authorCookie },
      }),
      makeCtx('menus/resolve'),
    );
    const authorMenus = (await authorMenusRes.json()) as {
      menus: Array<{ items: Array<{ label: string; children?: Array<{ label: string }> }> }>;
    };
    const sysGroup = authorMenus.menus[0]?.items.find((g) => g.label === 'System');
    const sysLabels = sysGroup?.children?.map((c) => c.label) ?? [];
    expect(sysLabels).toContain('Menus');
    expect(sysLabels).not.toContain('Users');
  });

  it('persists independent admin appearance settings via PATCH /theme and returns them in GET /schema', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [],
      },
      { cacheKey },
    );
    const handlers = createRVCMSRouteHandlers(getCMS);

    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'theme-admin@rvcms.dev',
          password: 'password123',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Rejects invalid color
    const badRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ customization: { primaryColor: 'red' } }),
      }),
      makeCtx('theme'),
    );
    expect(badRes.status).toBe(400);

    // Saves custom appearance independently
    const patchRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          theme: 'dark',
          customization: {
            primaryColor: '#4f46e5',
            borderRadius: 12,
            brandTitle: 'Studio Admin',
          },
        }),
      }),
      makeCtx('theme'),
    );
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toEqual({
      activeTheme: 'dark',
      customization: {
        primaryColor: '#4f46e5',
        borderRadius: 12,
        brandTitle: 'Studio Admin',
      },
    });

    // Reflected in GET /schema
    const schemaRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/schema'),
      makeCtx('schema'),
    );
    const schemaBody = (await schemaRes.json()) as {
      admin: {
        theme: { defaultTheme: string };
        customization?: { primaryColor?: string; borderRadius?: number; brandTitle?: string };
      };
    };
    expect(schemaBody.admin.theme.defaultTheme).toBe('dark');
    expect(schemaBody.admin.customization).toEqual({
      primaryColor: '#4f46e5',
      borderRadius: 12,
      brandTitle: 'Studio Admin',
    });

    // Resets customization cleanly
    const resetRes = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/theme', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ resetCustomization: true }),
      }),
      makeCtx('theme'),
    );
    expect(resetRes.status).toBe(200);
    expect(await resetRes.json()).toEqual({
      activeTheme: 'dark',
      customization: {},
    });
  });

  it('mounts custom plugin routes with auth, admin, CSRF, and 404 handling', async () => {
    const getCMS = createLocalCMS(
      () => ({
        db: sqliteAdapter({ url: ':memory:' }),
        plugins: [
          definePlugin({
            name: 'demo',
            version: '1.0.0',
            routes: [
              {
                method: 'GET',
                path: '/ping',
                handler: () =>
                  new Response(JSON.stringify({ ok: true, plugin: 'demo' }), {
                    headers: { 'Content-Type': 'application/json' },
                  }),
              },
              {
                method: 'GET',
                path: '/items/:id',
                handler: ({ params, cms }) =>
                  new Response(
                    JSON.stringify({
                      id: params.id,
                      dialect: cms.db.dialect,
                    }),
                    { headers: { 'Content-Type': 'application/json' } },
                  ),
              },
              {
                method: 'GET',
                path: '/private',
                requireAuth: true,
                handler: ({ req }) =>
                  new Response(JSON.stringify({ user: req.user?.email }), {
                    headers: { 'Content-Type': 'application/json' },
                  }),
              },
              {
                method: 'POST',
                path: '/admin-action',
                requireAdmin: true,
                handler: () =>
                  new Response(JSON.stringify({ done: true }), {
                    headers: { 'Content-Type': 'application/json' },
                  }),
              },
            ],
          }),
        ],
      }),
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);

    // Seed admin and editor accounts via real auth endpoints
    const adminSetupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'admin@rvcms.dev',
          password: 'Password123!',
          name: 'Admin',
        }),
      }),
      makeCtx('auth/setup'),
    );
    expect(adminSetupRes.status).toBe(201);
    const adminCookie = extractCookiePair(adminSetupRes.headers.get('set-cookie'));

    const createEditorRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          email: 'editor@rvcms.dev',
          password: 'Password123!',
          name: 'Editor',
          role: 'editor',
        }),
      }),
      makeCtx('users'),
    );
    expect(createEditorRes.status).toBe(201);

    const editorLoginRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'editor@rvcms.dev',
          password: 'Password123!',
        }),
      }),
      makeCtx('auth/login'),
    );
    expect(editorLoginRes.status).toBe(200);
    const editorCookie = extractCookiePair(editorLoginRes.headers.get('set-cookie'));

    // Public route
    const pingRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/demo/ping'),
      makeCtx('plugins/demo/ping'),
    );
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ ok: true, plugin: 'demo' });

    // Param route
    const itemRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/demo/items/xyz-42'),
      makeCtx('plugins/demo/items/xyz-42'),
    );
    expect(itemRes.status).toBe(200);
    expect(await itemRes.json()).toEqual({ id: 'xyz-42', dialect: 'sqlite' });

    // requireAuth route
    const unauthRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/demo/private'),
      makeCtx('plugins/demo/private'),
    );
    expect(unauthRes.status).toBe(401);

    const authRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/demo/private', {
        headers: { cookie: editorCookie },
      }),
      makeCtx('plugins/demo/private'),
    );
    expect(authRes.status).toBe(200);
    expect(await authRes.json()).toEqual({ user: 'editor@rvcms.dev' });

    // requireAdmin route
    const forbiddenRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/plugins/demo/admin-action', {
        method: 'POST',
        headers: { cookie: editorCookie },
      }),
      makeCtx('plugins/demo/admin-action'),
    );
    expect(forbiddenRes.status).toBe(403);

    const adminRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/plugins/demo/admin-action', {
        method: 'POST',
        headers: { cookie: adminCookie },
      }),
      makeCtx('plugins/demo/admin-action'),
    );
    expect(adminRes.status).toBe(200);
    expect(await adminRes.json()).toEqual({ done: true });

    // CSRF protection on cross-origin mutating cookie request
    const csrfRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/plugins/demo/admin-action', {
        method: 'POST',
        headers: {
          cookie: adminCookie,
          origin: 'https://evil.example',
        },
      }),
      makeCtx('plugins/demo/admin-action'),
    );
    expect(csrfRes.status).toBe(403);

    // Unknown plugin / route -> 404
    const missingPluginRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/unknown/ping'),
      makeCtx('plugins/unknown/ping'),
    );
    expect(missingPluginRes.status).toBe(404);

    const missingSubRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/demo/nope'),
      makeCtx('plugins/demo/nope'),
    );
    expect(missingSubRes.status).toBe(404);
  });

  it('mounts aiAssistantPlugin routes with auth and returns generated SEO metadata', async () => {
    const getCMS = createLocalCMS(
      () => ({
        db: sqliteAdapter({ url: ':memory:' }),
        plugins: [
          aiAssistantPlugin({
            provider: 'custom',
            model: 'test-ai',
            complete: async () =>
              JSON.stringify({
                metaTitle: 'AI Generated Title',
                metaDescription: 'AI generated summary description.',
              }),
          }),
        ],
      }),
      { cacheKey },
    );

    const handlers = createRVCMSRouteHandlers(getCMS);
    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ai-admin@rvcms.dev',
          password: 'Password123!',
          name: 'Admin',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    const unauthStatus = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/ai-assistant/status'),
      makeCtx('plugins/ai-assistant/status'),
    );
    expect(unauthStatus.status).toBe(401);

    const statusRes = await handlers.GET(
      new Request('http://localhost:3000/api/cms/plugins/ai-assistant/status', {
        headers: { cookie },
      }),
      makeCtx('plugins/ai-assistant/status'),
    );
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({
      configured: true,
      provider: 'custom',
      model: 'test-ai',
    });

    const seoRes = await handlers.POST(
      new Request(
        'http://localhost:3000/api/cms/plugins/ai-assistant/generate-seo',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            title: 'Headless CMS Guide',
            content: 'Everything about rvcms plugins.',
          }),
        },
      ),
      makeCtx('plugins/ai-assistant/generate-seo'),
    );
    expect(seoRes.status).toBe(200);
    expect(await seoRes.json()).toEqual({
      metaTitle: 'AI Generated Title',
      metaDescription: 'AI generated summary description.',
      provider: 'custom',
      model: 'test-ai',
    });
  });

  it('serves and secures /api/cms/site-themes list, preview, update, export, and import', async () => {
    const getCMS = createLocalCMS(
      () => ({
        db: sqliteAdapter({ url: ':memory:' }),
      }),
      { cacheKey },
    );
    const handlers = createRVCMSRouteHandlers(getCMS);

    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'theme-admin@rvcms.dev',
          password: 'Password123!',
          name: 'Admin',
        }),
      }),
      makeCtx('auth/setup'),
    );
    const adminCookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Create a viewer user
    await handlers.POST(
      new Request('http://localhost:3000/api/cms/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          email: 'viewer@rvcms.dev',
          password: 'Password123!',
          name: 'Viewer',
          role: 'viewer',
        }),
      }),
      makeCtx('users'),
    );
    const viewerLoginRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'viewer@rvcms.dev',
          password: 'Password123!',
        }),
      }),
      makeCtx('auth/login'),
    );
    const viewerCookie = extractCookiePair(
      viewerLoginRes.headers.get('set-cookie'),
    );

    // Public GET returns 5 built-in themes and ignores preview query for anonymous users
    const anonGet = await handlers.GET(
      new Request('http://localhost:3000/api/cms/site-themes?theme=saas-obsidian'),
      makeCtx('site-themes'),
    );
    expect(anonGet.status).toBe(200);
    const anonBody = (await anonGet.json()) as {
      themes: Array<{ id: string }>;
      activeThemeId: string;
      resolved: { id: string; isPreview: boolean };
    };
    expect(anonBody.themes).toHaveLength(5);
    expect(anonBody.activeThemeId).toBe('editorial-paper');
    expect(anonBody.resolved.id).toBe('editorial-paper');
    expect(anonBody.resolved.isPreview).toBe(false);

    // Admin preview query is allowed
    const adminPreview = await handlers.GET(
      new Request('http://localhost:3000/api/cms/site-themes?theme=saas-obsidian', {
        headers: { cookie: adminCookie },
      }),
      makeCtx('site-themes'),
    );
    expect(adminPreview.status).toBe(200);
    expect(
      ((await adminPreview.json()) as { resolved: { id: string; isPreview: boolean } }).resolved,
    ).toMatchObject({ id: 'saas-obsidian', isPreview: true });

    // Unauthenticated & viewer PATCH rejected
    const unauthPatch = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/site-themes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeThemeId: 'saas-obsidian' }),
      }),
      makeCtx('site-themes'),
    );
    expect(unauthPatch.status).toBe(401);

    const viewerPatch = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/site-themes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: viewerCookie },
        body: JSON.stringify({ activeThemeId: 'saas-obsidian' }),
      }),
      makeCtx('site-themes'),
    );
    expect(viewerPatch.status).toBe(403);

    // Unknown themeId returns 400
    const badPatch = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/site-themes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({ activeThemeId: 'unknown-theme' }),
      }),
      makeCtx('site-themes'),
    );
    expect(badPatch.status).toBe(400);

    // Admin switches theme with custom accent & radius
    const okPatch = await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/site-themes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          activeThemeId: 'saas-obsidian',
          customization: { accent: '#6366f1', radius: 18 },
        }),
      }),
      makeCtx('site-themes'),
    );
    expect(okPatch.status).toBe(200);
    const okBody = (await okPatch.json()) as {
      activeThemeId: string;
      resolved: { tokens: { accent: string; radius: number } };
    };
    expect(okBody.activeThemeId).toBe('saas-obsidian');
    expect(okBody.resolved.tokens.accent).toBe('#6366f1');
    expect(okBody.resolved.tokens.radius).toBe(18);

    // Export & import round-trip (viewer rejected, admin succeeds)
    const viewerExport = await handlers.GET(
      new Request('http://localhost:3000/api/cms/site-themes/export', {
        headers: { cookie: viewerCookie },
      }),
      makeCtx('site-themes/export'),
    );
    expect(viewerExport.status).toBe(403);

    const adminExport = await handlers.GET(
      new Request('http://localhost:3000/api/cms/site-themes/export?theme=saas-obsidian', {
        headers: { cookie: adminCookie },
      }),
      makeCtx('site-themes/export'),
    );
    expect(adminExport.status).toBe(200);
    const preset = (await adminExport.json()) as Record<string, unknown>;
    expect(preset.version).toBe(1);
    expect(preset.themeId).toBe('saas-obsidian');

    // Reset all then import preset back
    await handlers.PATCH(
      new Request('http://localhost:3000/api/cms/site-themes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({ resetAll: true }),
      }),
      makeCtx('site-themes'),
    );

    const importRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/site-themes/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify(preset),
      }),
      makeCtx('site-themes/import'),
    );
    expect(importRes.status).toBe(200);
    const importBody = (await importRes.json()) as {
      activeThemeId: string;
      resolved: { tokens: { accent: string; radius: number } };
    };
    expect(importBody.activeThemeId).toBe('saas-obsidian');
    expect(importBody.resolved.tokens.accent).toBe('#6366f1');
    expect(importBody.resolved.tokens.radius).toBe(18);
  });

  it('forwards Request to getCMS(request) for isolated multi-tenant routing', async () => {
    const makeTenant = async (label: string) => {
      const cms = createRVCMS(
        defineConfig({
          db: new MemoryDatabaseAdapter(),
          collections: [
            {
              slug: 'notes',
              drafts: false,
              access: { read: () => true, create: () => true },
              fields: [field.text('title', { required: true })],
            },
          ],
        }),
      );
      await cms.init();
      await cms.create('notes', { title: `Hello from ${label}` }, { req: { user: null, overrideAccess: true } });
      return cms;
    };

    const tenantA = await makeTenant('Tenant A');
    const tenantB = await makeTenant('Tenant B');
    const registry: Record<string, typeof tenantA> = {
      'tenant-a.example.com': tenantA,
      'tenant-b.example.com': tenantB,
    };

    const handlers = createRVCMSRouteHandlers((request) => {
      const host = new URL(request.url).hostname;
      return registry[host] ?? tenantA;
    });

    const resA = await handlers.GET(
      new Request('https://tenant-a.example.com/api/cms/collections/notes'),
      makeCtx('collections/notes'),
    );
    const bodyA = (await resA.json()) as { docs: Array<{ title: string }> };
    expect(bodyA.docs.map((d) => d.title)).toEqual(['Hello from Tenant A']);

    const resB = await handlers.GET(
      new Request('https://tenant-b.example.com/api/cms/collections/notes'),
      makeCtx('collections/notes'),
    );
    const bodyB = (await resB.json()) as { docs: Array<{ title: string }> };
    expect(bodyB.docs.map((d) => d.title)).toEqual(['Hello from Tenant B']);

    await tenantA.close();
    await tenantB.close();
  });
});
