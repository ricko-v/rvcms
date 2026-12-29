import { describe, expect, it } from 'vitest';
import {
  createRVCMS,
  MemoryDatabaseAdapter,
  type RequestContext,
} from '../src/index.js';

describe('privacy-first analytics', () => {
  it('sanitizes events, skips admin/api paths, aggregates summary, and tracks form submissions', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [],
    });
    await cms.init();

    // Admin and API paths must be ignored
    expect((await cms.recordAnalyticsEvent({ path: '/admin' })).recorded).toBe(false);
    expect((await cms.recordAnalyticsEvent({ path: '/admin/pages' })).recorded).toBe(false);
    expect((await cms.recordAnalyticsEvent({ path: '/api/cms/health' })).recorded).toBe(false);
    expect((await cms.recordAnalyticsEvent({ path: '/_next/static/chunk.js' })).recorded).toBe(false);

    // Public events with query/hash, referrer, host, and UA detection
    expect(
      (
        await cms.recordAnalyticsEvent({
          path: '/?lang=en#features',
          locale: 'en',
          referrer: 'https://google.com/search?q=rvcms',
          host: 'example.com',
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile',
        })
      ).recorded,
    ).toBe(true);

    expect(
      (
        await cms.recordAnalyticsEvent({
          path: '/about?lang=id',
          locale: 'id',
          referrer: 'https://example.com/home',
          host: 'example.com',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        })
      ).recorded,
    ).toBe(true);

    expect(
      (
        await cms.recordAnalyticsEvent({
          path: '/',
          locale: 'id',
          referrer: 'https://github.com/ricko-v/rvcms',
          host: 'example.com',
          userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
        })
      ).recorded,
    ).toBe(true);

    const adminReq: RequestContext = {
      user: { id: 'u1', email: 'admin@example.com', role: 'admin', name: 'Admin' },
    };

    // Unauthenticated users cannot view summary
    await expect(cms.getAnalyticsSummary({ days: 7 })).rejects.toThrow();

    // Form submission auto-records a conversion event
    await cms.create(
      'forms',
      {
        name: 'Contact',
        slug: 'contact',
        active: true,
        fields: [{ id: 'f1', name: 'email', label: 'Email', type: 'email', required: true }],
        submitLabel: 'Send',
        successMessage: 'Thanks!',
      },
      { req: { user: adminReq.user, overrideAccess: true } },
    );
    await cms.submitForm('contact', { email: 'hi@example.com' });

    const summary = await cms.getAnalyticsSummary({ days: 7, req: adminReq });
    expect(summary.days).toBe(7);
    expect(summary.daily).toHaveLength(7);
    expect(summary.totalPageviews).toBe(3);
    expect(summary.totalFormSubmits).toBe(1);
    expect(summary.uniquePaths).toBe(2);
    expect(summary.conversionRate).toBeCloseTo(33.3, 1);
    expect(summary.topPages[0]).toEqual({ path: '/', views: 2 });
    expect(summary.topReferrers.map((r) => r.referrer).sort()).toEqual([
      'direct',
      'github.com',
      'google.com',
    ]);
    expect(summary.devices.map((d) => d.device).sort()).toEqual([
      'desktop',
      'mobile',
      'tablet',
    ]);
    expect(summary.locales.find((l) => l.locale === 'id')?.views).toBe(2);
    expect(summary.locales.find((l) => l.locale === 'en')?.views).toBe(1);
  });
});
