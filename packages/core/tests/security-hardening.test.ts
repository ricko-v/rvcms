import { describe, expect, it, vi } from 'vitest';
import {
  createRVCMS,
  escapeCsvCell,
  field,
  isPrivateIpAddress,
  matchesWhere,
  MemoryDatabaseAdapter,
  normalizeFindQuery,
  sanitizeRelativeRedirect,
  validateSafeRedirectUrl,
  validateWebhookUrl,
  type RequestContext,
  type StorageAdapter,
  type WhereClause,
} from '../src/index.js';

function createMockStorage(): StorageAdapter {
  const store = new Map<string, Buffer>();
  return {
    name: 'mock',
    provider: 'local',
    supportsPresignedUpload: false,
    async upload(input) {
      const buf =
        input.body instanceof Uint8Array
          ? Buffer.from(input.body)
          : Buffer.alloc(0);
      store.set(input.key, buf);
      return { key: input.key, url: `/api/cms/media/file/${input.key}`, size: buf.byteLength };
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
  };
}

describe('security hardening (@rvcms/core)', () => {
  it('blocks private/loopback/metadata/non-http webhook URLs by default', () => {
    expect(validateWebhookUrl('https://hooks.example.com/cms').hostname).toBe(
      'hooks.example.com',
    );
    expect(validateWebhookUrl('http://8.8.8.8/hook').hostname).toBe('8.8.8.8');

    const blocked = [
      'http://127.0.0.1/hook',
      'http://localhost:3000/hook',
      'http://sub.localhost/hook',
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://10.0.0.5/x',
      'http://172.16.0.10/x',
      'http://192.168.1.1/x',
      'http://100.64.0.1/x',
      'http://0.0.0.0/x',
      'http://[::1]/x',
      'http://[::ffff:127.0.0.1]/x',
      'http://[::ffff:169.254.169.254]/x',
      'http://[fc00::1]/x',
      'http://[fe80::1]/x',
      'http://user:pass@hooks.example.com/cms',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'ftp://hooks.example.com/cms',
    ];

    for (const url of blocked) {
      expect(() => validateWebhookUrl(url), `should block ${url}`).toThrow();
    }

    expect(isPrivateIpAddress('127.0.0.1')).toBe(true);
    expect(isPrivateIpAddress('::ffff:7f00:1')).toBe(true);
    expect(isPrivateIpAddress('93.184.216.34')).toBe(false);

    // Explicit opt-in allows private destinations (e.g. local dev)
    expect(
      validateWebhookUrl('http://127.0.0.1:4000/hook', { allowPrivate: true })
        .hostname,
    ).toBe('127.0.0.1');
  });

  it('prevents cms.testWebhook from calling private URLs', async () => {
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      webhookFetch: fetchMock,
      collections: [],
    });
    await cms.init();

    const adminReq: RequestContext = {
      user: { id: 'admin-1', email: 'admin@example.com', role: 'admin' },
    };

    const hook = await cms.create(
      'webhooks',
      {
        name: 'Metadata SSRF',
        url: 'http://169.254.169.254/latest/meta-data/',
        active: true,
      },
      { req: adminReq },
    );

    const res = await cms.testWebhook(hook.id, { req: adminReq });
    expect(res.ok).toBe(false);
    expect(res.status).toBeNull();
    expect(res.error).toContain('not allowed');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('validates redirect URLs and sanitizes relative redirects', () => {
    expect(validateSafeRedirectUrl('/posts/hello')).toBe('/posts/hello');
    expect(validateSafeRedirectUrl('https://example.com/page')).toBe(
      'https://example.com/page',
    );
    expect(validateSafeRedirectUrl('http://example.com/page')).toBe(
      'http://example.com/page',
    );

    const bad = [
      '',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      '//evil.com',
      '/\\evil.com',
      '/good\\..\\bad',
      'https://example.com/\r\nInjected: 1',
    ];
    for (const target of bad) {
      expect(() => validateSafeRedirectUrl(target), `should reject ${target}`).toThrow();
    }

    expect(sanitizeRelativeRedirect('/posts/draft-1')).toBe('/posts/draft-1');
    expect(sanitizeRelativeRedirect('//evil.com')).toBe('/');
    expect(sanitizeRelativeRedirect('/\\evil.com')).toBe('/');
    expect(sanitizeRelativeRedirect('https://evil.com')).toBe('/');
    expect(sanitizeRelativeRedirect('/a\\b')).toBe('/');
    expect(sanitizeRelativeRedirect('/ok\r\nheader')).toBe('/');
  });

  it('blocks dangerous active uploads by default while keeping PNG and SVG allowed', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: createMockStorage(),
      collections: [],
    });
    await cms.init();

    const adminReq: RequestContext = {
      user: { id: 'admin-1', email: 'admin@example.com', role: 'admin' },
    };

    const expectBlockedUpload = async (input: {
      filename: string;
      contentType: string;
      body: Buffer;
    }) => {
      try {
        await cms.media.upload(input, { req: adminReq });
        throw new Error(`Expected upload ${input.filename} to fail`);
      } catch (err) {
        expect(
          String(
            (err as { issues?: Array<{ message: string }> }).issues?.[0]
              ?.message ?? '',
          ),
        ).toMatch(/blocked/i);
      }
    };

    await expectBlockedUpload({
      filename: 'xss.html',
      contentType: 'text/html',
      body: Buffer.from('<script>alert(1)</script>'),
    });

    await expectBlockedUpload({
      filename: 'payload.js',
      contentType: 'application/javascript',
      body: Buffer.from('alert(1)'),
    });

    await expectBlockedUpload({
      filename: 'sneaky.html',
      contentType: 'image/png',
      body: Buffer.from('<html></html>'),
    });

    const png = await cms.media.upload(
      {
        filename: 'photo.png',
        contentType: 'image/png',
        body: Buffer.from([137, 80, 78, 71]),
      },
      { req: adminReq },
    );
    expect(png.mimeType).toBe('image/png');

    const svg = await cms.media.upload(
      {
        filename: 'logo.svg',
        contentType: 'image/svg+xml',
        body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      },
      { req: adminReq },
    );
    expect(svg.mimeType).toBe('image/svg+xml');
  });

  it('enforces RBAC on analytics_events and document_comments', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: { read: () => true, create: () => true },
        },
      ],
    });
    await cms.init();

    const adminReq: RequestContext = {
      user: { id: 'admin-1', email: 'admin@example.com', role: 'admin' },
    };
    const editorReq: RequestContext = {
      user: { id: 'editor-1', email: 'editor@example.com', role: 'editor' },
    };
    const viewerReq: RequestContext = {
      user: { id: 'viewer-1', email: 'viewer@example.com', role: 'viewer' },
    };

    const post = await cms.create('posts', { title: 'Test Post' }, { req: adminReq });

    // Record an analytics event
    await cms.recordAnalyticsEvent({ path: '/test' });
    const events = await cms.find('analytics_events', {}, { req: adminReq });
    expect(events.docs.length).toBe(1);
    const eventId = events.docs[0]!.id;

    // Viewer cannot delete analytics_events
    await expect(
      cms.delete('analytics_events', eventId, { req: viewerReq }),
    ).rejects.toThrow();

    // Admin can delete analytics_events
    expect(await cms.delete('analytics_events', eventId, { req: adminReq })).toBe(
      true,
    );

    // Editor creates a comment
    const comment = await cms.create(
      'document_comments',
      {
        collection: 'posts',
        documentId: post.id,
        body: 'Initial note',
        authorId: 'editor-1',
        authorEmail: 'editor@example.com',
      },
      { req: editorReq },
    );

    // Viewer cannot update or delete editor's comment
    await expect(
      cms.update(
        'document_comments',
        comment.id,
        { body: 'Tampered' },
        { req: viewerReq },
      ),
    ).rejects.toThrow();
    await expect(
      cms.delete('document_comments', comment.id, { req: viewerReq }),
    ).rejects.toThrow();

    // Author can update own comment
    const updated = await cms.update(
      'document_comments',
      comment.id,
      { body: 'Author edit' },
      { req: editorReq },
    );
    expect(updated.body).toBe('Author edit');

    // Admin can delete any comment
    expect(
      await cms.delete('document_comments', comment.id, { req: adminReq }),
    ).toBe(true);
  });

  it('neutralizes CSV formula injection while keeping numeric negative values intact', () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil.com","Click")')).toBe(
      `"'=HYPERLINK(""http://evil.com"",""Click"")"`,
    );
    expect(escapeCsvCell('+cmd|"/C calc"!A0')).toBe(`"'+cmd|""/C calc""!A0"`);
    expect(escapeCsvCell('@SUM(1,2)')).toBe(`"'@SUM(1,2)"`);
    expect(escapeCsvCell('-cmd')).toBe(`'-cmd`);
    expect(escapeCsvCell('-42')).toBe('-42');
    expect(escapeCsvCell('-3.14')).toBe('-3.14');
  });

  it('blocks prototype key traversal and deep nested where recursion', () => {
    const doc = { title: 'Safe' };
    expect(
      matchesWhere(doc, { '__proto__.polluted': { equals: true } }),
    ).toBe(false);
    expect(
      matchesWhere(doc, { constructor: { exists: true } }),
    ).toBe(false);
    expect(
      matchesWhere(doc, { 'nested.prototype.x': { equals: 1 } }),
    ).toBe(false);

    let deep: WhereClause = { title: { equals: 'Safe' } };
    for (let i = 0; i < 15; i++) {
      deep = { and: [deep] };
    }
    expect(() => normalizeFindQuery({ where: deep })).toThrowError(
      expect.objectContaining({
        issues: expect.arrayContaining([
          expect.objectContaining({ message: expect.stringMatching(/depth/i) }),
        ]),
      }),
    );
    expect(matchesWhere(doc, deep)).toBe(false);
  });
});
