import { consoleEmailAdapter, field, type StorageAdapter } from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createRVCMSRouteHandlers,
  verifyCsrfOrigin,
} from '../src/api/index.js';
import { createLocalCMS, resetLocalCMS } from '../src/local.js';
import { createRVCMSRedirectProxy } from '../src/middleware/redirects.js';

function createMemoryStorage(): StorageAdapter {
  const store = new Map<string, { body: Buffer; contentType: string }>();
  return {
    name: 'memory',
    provider: 'local',
    supportsPresignedUpload: false,
    async upload(input) {
      const buf =
        input.body instanceof Uint8Array
          ? Buffer.from(input.body)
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

describe('security hardening (@rvcms/next)', () => {
  const cacheKey = '__rvcms_test_security__';

  afterEach(async () => {
    await resetLocalCMS(cacheKey);
  });

  it('neutralizes SVG media XSS, blocks HTML uploads, and keeps PNG inline', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        storage: createMemoryStorage(),
        collections: [],
      },
      { cacheKey },
    );
    const handlers = createRVCMSRouteHandlers(getCMS);

    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@rvcms.dev', password: 'password123' }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // HTML upload blocked with 400
    const htmlForm = new FormData();
    htmlForm.append(
      'file',
      new File(['<script>alert(1)</script>'], 'xss.html', { type: 'text/html' }),
    );
    const htmlRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/upload', {
        method: 'POST',
        headers: { cookie },
        body: htmlForm,
      }),
      makeCtx('media/upload'),
    );
    expect(htmlRes.status).toBe(400);

    // SVG upload succeeds but is served sandboxed + attachment + nosniff
    const svgForm = new FormData();
    svgForm.append(
      'file',
      new File(['<svg><script>alert(1)</script></svg>'], 'logo.svg', {
        type: 'image/svg+xml',
      }),
    );
    const svgUpload = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/upload', {
        method: 'POST',
        headers: { cookie },
        body: svgForm,
      }),
      makeCtx('media/upload'),
    );
    expect(svgUpload.status).toBe(201);
    const svgDoc = (await svgUpload.json()) as { key: string };

    const svgFetch = await handlers.GET(
      new Request(`http://localhost:3000/api/cms/media/file/${svgDoc.key}`),
      makeCtx(`media/file/${svgDoc.key}`),
    );
    expect(svgFetch.status).toBe(200);
    expect(svgFetch.headers.get('x-content-type-options')).toBe('nosniff');
    expect(svgFetch.headers.get('content-security-policy')).toContain('sandbox');
    expect(svgFetch.headers.get('content-disposition')).toContain('attachment');

    // PNG upload served inline with nosniff + sandbox CSP (no attachment)
    const pngForm = new FormData();
    pngForm.append(
      'file',
      new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', {
        type: 'image/png',
      }),
    );
    const pngUpload = await handlers.POST(
      new Request('http://localhost:3000/api/cms/media/upload', {
        method: 'POST',
        headers: { cookie },
        body: pngForm,
      }),
      makeCtx('media/upload'),
    );
    expect(pngUpload.status).toBe(201);
    const pngDoc = (await pngUpload.json()) as { key: string };

    const pngFetch = await handlers.GET(
      new Request(`http://localhost:3000/api/cms/media/file/${pngDoc.key}`),
      makeCtx(`media/file/${pngDoc.key}`),
    );
    expect(pngFetch.status).toBe(200);
    expect(pngFetch.headers.get('x-content-type-options')).toBe('nosniff');
    expect(pngFetch.headers.get('content-security-policy')).toContain('sandbox');
    expect(pngFetch.headers.get('content-disposition')).toBeNull();
  });

  it('rejects SSRF webhook URLs and dangerous redirect URLs with 400', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [
          {
            slug: 'posts',
            fields: [field.text('title', { required: true })],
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
        body: JSON.stringify({ email: 'admin@rvcms.dev', password: 'password123' }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    for (const badWebhook of [
      'http://169.254.169.254/latest/meta-data/',
      'http://127.0.0.1:8080/hook',
      'http://localhost/internal',
    ]) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/webhooks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ name: 'Bad', url: badWebhook, active: true }),
        }),
        makeCtx('webhooks'),
      );
      expect(res.status, `webhook ${badWebhook}`).toBe(400);
    }

    for (const badRedirect of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '//evil.com/phish',
      '/\\evil.com/phish',
    ]) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/redirects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            fromPath: '/old-link',
            toUrl: badRedirect,
            statusCode: '301',
          }),
        }),
        makeCtx('redirects'),
      );
      expect(res.status, `redirect ${badRedirect}`).toBe(400);
    }
  });

  it('rate limits auth mutation routes and prevents X-Forwarded-For spoofing when trustProxy is false', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        email: consoleEmailAdapter({ silent: true }),
        collections: [],
      },
      { cacheKey },
    );
    const handlers = createRVCMSRouteHandlers(getCMS, {
      trustProxy: false,
      rateLimit: {
        loginMax: 2,
        loginWindowMs: 60_000,
        authMutationMax: 2,
        authMutationWindowMs: 60_000,
      },
    });

    const setupRes = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sec@rvcms.dev', password: 'password123' }),
      }),
      makeCtx('auth/setup'),
    );
    const cookie = extractCookiePair(setupRes.headers.get('set-cookie'));

    // Rotate X-Forwarded-For; should still hit rate limit on 3rd attempt
    for (let i = 1; i <= 2; i++) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': `203.0.113.${i}`,
          },
          body: JSON.stringify({ email: 'sec@rvcms.dev', password: 'wrong' }),
        }),
        makeCtx('auth/login'),
      );
      expect(res.status).toBe(401);
    }
    const blockedLogin = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.99',
        },
        body: JSON.stringify({ email: 'sec@rvcms.dev', password: 'wrong' }),
      }),
      makeCtx('auth/login'),
    );
    expect(blockedLogin.status).toBe(429);
    expect(blockedLogin.headers.get('retry-after')).toBeTruthy();

    // reset-password rate limiting
    for (let i = 1; i <= 2; i++) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/auth/reset-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': `198.51.100.${i}`,
          },
          body: JSON.stringify({ token: 'bad', password: 'newpassword123' }),
        }),
        makeCtx('auth/reset-password'),
      );
      expect(res.status).toBe(401);
    }
    const blockedReset = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.99',
        },
        body: JSON.stringify({ token: 'bad', password: 'newpassword123' }),
      }),
      makeCtx('auth/reset-password'),
    );
    expect(blockedReset.status).toBe(429);

    // change-password rate limiting
    for (let i = 1; i <= 2; i++) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            currentPassword: 'wrong',
            newPassword: 'newpassword123',
          }),
        }),
        makeCtx('auth/change-password'),
      );
      expect(res.status).toBe(401);
    }
    const blockedChange = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          currentPassword: 'wrong',
          newPassword: 'newpassword123',
        }),
      }),
      makeCtx('auth/change-password'),
    );
    expect(blockedChange.status).toBe(429);

    // 2fa/disable rate limiting
    for (let i = 1; i <= 2; i++) {
      const res = await handlers.POST(
        new Request('http://localhost:3000/api/cms/auth/2fa/disable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ password: 'wrong' }),
        }),
        makeCtx('auth/2fa/disable'),
      );
      expect(res.status).toBe(401);
    }
    const blockedDisable = await handlers.POST(
      new Request('http://localhost:3000/api/cms/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ password: 'wrong' }),
      }),
      makeCtx('auth/2fa/disable'),
    );
    expect(blockedDisable.status).toBe(429);
  });

  it('ignores spoofed X-Forwarded-Host in verifyCsrfOrigin unless trustProxy is true', () => {
    const req = new Request('http://localhost:3000/api/cms/collections/posts', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'https',
      },
    });
    const url = new URL(req.url);

    expect(() =>
      verifyCsrfOrigin(req, url, { trustProxy: false }),
    ).toThrow(/Origin mismatch/);

    expect(() =>
      verifyCsrfOrigin(req, url, { trustProxy: true }),
    ).not.toThrow();

    const missingOriginReq = new Request(
      'http://localhost:3000/api/cms/collections/posts',
      { method: 'POST' },
    );
    expect(() =>
      verifyCsrfOrigin(missingOriginReq, url, { requireOrigin: true }),
    ).toThrow(/Missing Origin or Referer/);
  });

  it('refuses dangerous redirect targets in createRVCMSRedirectProxy', async () => {
    for (const target of ['javascript:alert(1)', '//evil.com', '/\\evil.com']) {
      const proxy = createRVCMSRedirectProxy({
        fetch: async () =>
          new Response(
            JSON.stringify({ matched: true, toUrl: target, statusCode: 301 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      });
      const res = await proxy(new Request('https://site.example/old'));
      expect(res, `proxy should reject ${target}`).toBeNull();
    }
  });

  it('rejects oversized JSON request bodies with 413 PAYLOAD_TOO_LARGE', async () => {
    const getCMS = createLocalCMS(
      {
        db: sqliteAdapter({ url: ':memory:' }),
        collections: [],
      },
      { cacheKey },
    );
    const handlers = createRVCMSRouteHandlers(getCMS);
    const bigPayload = JSON.stringify({ data: 'x'.repeat(2 * 1024 * 1024 + 64) });
    const res = await handlers.POST(
      new Request('http://localhost:3000/api/cms/forms/contact/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bigPayload,
      }),
      makeCtx('forms/contact/submit'),
    );
    expect(res.status).toBe(413);
    const json = (await res.json()) as { error?: { code?: string } };
    expect(json.error?.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
