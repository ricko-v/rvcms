import { describe, expect, it, vi } from 'vitest';
import { createRVCMSRedirectProxy } from '../src/middleware/redirects.js';

describe('createRVCMSRedirectProxy', () => {
  it('redirects 301 and 302 responses and preserves query strings', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const path = url.searchParams.get('path');
      if (path === '/old-post') {
        return new Response(
          JSON.stringify({
            matched: true,
            fromPath: '/old-post',
            toUrl: '/posts/new-post',
            statusCode: 301,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (path === '/external') {
        return new Response(
          JSON.stringify({
            matched: true,
            fromPath: '/external',
            toUrl: 'https://example.com/docs',
            statusCode: 302,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ matched: false }), { status: 200 });
    });

    const proxy = createRVCMSRedirectProxy({ fetch: mockFetch });

    const r1 = await proxy(
      new Request('https://site.local/old-post?utm=news'),
    );
    expect(r1?.status).toBe(301);
    expect(r1?.headers.get('location')).toBe(
      'https://site.local/posts/new-post?utm=news',
    );

    const r2 = await proxy(new Request('https://site.local/external'));
    expect(r2?.status).toBe(302);
    expect(r2?.headers.get('location')).toBe('https://example.com/docs');

    const miss = await proxy(new Request('https://site.local/no-match'));
    expect(miss).toBeNull();
  });

  it('skips ignored prefixes, static assets, and non-GET/HEAD methods', async () => {
    const mockFetch = vi.fn();
    const proxy = createRVCMSRedirectProxy({ fetch: mockFetch });

    expect(await proxy(new Request('https://site.local/admin'))).toBeNull();
    expect(await proxy(new Request('https://site.local/api/cms/health'))).toBeNull();
    expect(await proxy(new Request('https://site.local/_next/static/app.js'))).toBeNull();
    expect(await proxy(new Request('https://site.local/logo.png'))).toBeNull();
    expect(
      await proxy(new Request('https://site.local/old', { method: 'POST' })),
    ).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('fails open when resolver throws or returns non-200', async () => {
    const throwingFetch = vi.fn(async () => {
      throw new Error('network down');
    });
    const proxy1 = createRVCMSRedirectProxy({ fetch: throwingFetch });
    expect(await proxy1(new Request('https://site.local/old'))).toBeNull();

    const errorFetch = vi.fn(async () => new Response('fail', { status: 500 }));
    const proxy2 = createRVCMSRedirectProxy({ fetch: errorFetch });
    expect(await proxy2(new Request('https://site.local/old'))).toBeNull();
  });

  it('caches unmatched paths in memory for cacheTtlMs and bypasses when disabled', async () => {
    const missFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ matched: false }), { status: 200 }),
    );
    const cachedProxy = createRVCMSRedirectProxy({
      fetch: missFetch,
      cacheTtlMs: 30_000,
    });

    await cachedProxy(new Request('https://site.local/normal-page'));
    await cachedProxy(new Request('https://site.local/normal-page'));
    expect(missFetch).toHaveBeenCalledTimes(1);

    const uncachedProxy = createRVCMSRedirectProxy({
      fetch: missFetch,
      cacheTtlMs: 0,
    });
    await uncachedProxy(new Request('https://site.local/normal-page'));
    await uncachedProxy(new Request('https://site.local/normal-page'));
    expect(missFetch).toHaveBeenCalledTimes(3);
  });

  it('skips excessively long paths and uses internalOrigin when configured', async () => {
    const seenUrls: string[] = [];
    const proxy = createRVCMSRedirectProxy({
      internalOrigin: 'http://127.0.0.1:4000',
      fetch: async (input) => {
        seenUrls.push(String(input));
        return new Response(JSON.stringify({ matched: false }), { status: 200 });
      },
    });

    const longPath = `/${'a'.repeat(520)}`;
    expect(await proxy(new Request(`https://spoofed.example${longPath}`))).toBeNull();
    expect(seenUrls).toHaveLength(0);

    await proxy(new Request('https://spoofed.example/check-me'));
    expect(seenUrls[0]).toBe(
      'http://127.0.0.1:4000/api/cms/redirects/resolve?path=%2Fcheck-me',
    );
  });
});
