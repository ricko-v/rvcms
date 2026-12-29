import type { RVCMS } from '@rvcms/core';

export interface SitemapEntry {
  url: string;
  lastModified?: string | Date;
  changeFrequency?:
    | 'always'
    | 'hourly'
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'yearly'
    | 'never';
  priority?: number;
}

export interface RVCMSSitemapOptions {
  siteUrl: string;
  pagesSlug?: string;
  postsSlug?: string;
  postsPrefix?: string;
  homePageSlug?: string;
}

export interface RVCMSRobotsOptions {
  siteUrl: string;
  disallow?: string[];
}

export interface RVCMSRssOptions {
  siteUrl: string;
  title?: string;
  description?: string;
  postsSlug?: string;
  postsPrefix?: string;
  limit?: number;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function normalizeBaseUrl(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, '');
}

export async function generateRVCMSSitemap(
  cms: RVCMS,
  options: RVCMSSitemapOptions,
): Promise<SitemapEntry[]> {
  const baseUrl = normalizeBaseUrl(options.siteUrl);
  const pagesSlug = options.pagesSlug ?? 'pages';
  const postsSlug = options.postsSlug ?? 'posts';
  const postsPrefix = (options.postsPrefix ?? '/posts').replace(/\/+$/, '');

  await cms.refreshDynamicContentTypes().catch(() => {});

  let homePageSlug = options.homePageSlug?.trim().toLowerCase() ?? '';
  if (!homePageSlug && cms.config.globalMap.has('site_settings')) {
    const settings = await cms
      .getGlobal('site_settings', { req: { user: null, overrideAccess: true } })
      .catch(() => null);
    if (
      settings &&
      typeof settings.homePageSlug === 'string' &&
      settings.homePageSlug.trim()
    ) {
      homePageSlug = settings.homePageSlug.trim().toLowerCase();
    }
  }
  if (!homePageSlug) {
    homePageSlug = 'home';
  }

  const entries: SitemapEntry[] = [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
    },
  ];

  if (cms.config.collectionMap.has(pagesSlug)) {
    const pagesRes = await cms
      .find(
        pagesSlug,
        { status: 'published', limit: 500, sort: '-updatedAt' },
        { req: { user: null } },
      )
      .catch(() => null);
    for (const doc of pagesRes?.docs ?? []) {
      const slug = typeof doc.slug === 'string' ? doc.slug.trim() : '';
      if (!slug || slug.toLowerCase() === homePageSlug) continue;
      entries.push({
        url: `${baseUrl}/${encodeURIComponent(slug)}`,
        lastModified: doc.updatedAt ? new Date(doc.updatedAt) : undefined,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
  }

  if (cms.config.collectionMap.has(postsSlug)) {
    const postsRes = await cms
      .find(
        postsSlug,
        { status: 'published', limit: 500, sort: '-updatedAt' },
        { req: { user: null } },
      )
      .catch(() => null);
    for (const doc of postsRes?.docs ?? []) {
      const slug = typeof doc.slug === 'string' ? doc.slug.trim() : '';
      if (!slug) continue;
      entries.push({
        url: `${baseUrl}${postsPrefix}/${encodeURIComponent(slug)}`,
        lastModified: doc.updatedAt ? new Date(doc.updatedAt) : undefined,
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
  }

  return entries;
}

export function generateRVCMSRobots(options: RVCMSRobotsOptions) {
  const baseUrl = normalizeBaseUrl(options.siteUrl);
  const disallow = Array.from(
    new Set(['/admin', '/api', ...(options.disallow ?? [])]),
  );
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

export function createRVCMSRssHandler(
  getCMS: () => Promise<RVCMS> | RVCMS,
  options: RVCMSRssOptions,
): () => Promise<Response> {
  const baseUrl = normalizeBaseUrl(options.siteUrl);
  const postsSlug = options.postsSlug ?? 'posts';
  const postsPrefix = (options.postsPrefix ?? '/posts').replace(/\/+$/, '');
  const limit = Math.max(1, Math.min(100, options.limit ?? 25));

  return async (): Promise<Response> => {
    const cms = await getCMS();
    const settings = cms.config.globalMap.has('site_settings')
      ? await cms
          .getGlobal('site_settings', {
            req: { user: null, overrideAccess: true },
          })
          .catch(() => null)
      : null;

    const channelTitle =
      options.title ??
      (typeof settings?.siteName === 'string' && settings.siteName.trim()
        ? settings.siteName
        : 'rvcms');
    const channelDesc =
      options.description ??
      (typeof settings?.tagline === 'string' && settings.tagline.trim()
        ? settings.tagline
        : 'Latest published posts');

    const docs = cms.config.collectionMap.has(postsSlug)
      ? ((
          await cms
            .find(
              postsSlug,
              { status: 'published', sort: '-createdAt', limit },
              { req: { user: null } },
            )
            .catch(() => null)
        )?.docs ?? [])
      : [];

    const itemsXml = docs
      .map((doc) => {
        const slug = typeof doc.slug === 'string' ? doc.slug.trim() : doc.id;
        const link = `${baseUrl}${postsPrefix}/${encodeURIComponent(slug)}`;
        const title = String(doc.title ?? 'Untitled');
        const desc =
          typeof doc.excerpt === 'string'
            ? doc.excerpt
            : typeof doc.summary === 'string'
              ? doc.summary
              : '';
        const dateRaw =
          typeof doc.publishedAt === 'string' && doc.publishedAt
            ? doc.publishedAt
            : (doc.updatedAt ?? doc.createdAt);
        const pubDate = dateRaw ? new Date(String(dateRaw)).toUTCString() : null;
        return [
          '    <item>',
          `      <title>${escapeXml(title)}</title>`,
          `      <link>${escapeXml(link)}</link>`,
          `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
          desc ? `      <description>${escapeXml(desc)}</description>` : null,
          pubDate ? `      <pubDate>${escapeXml(pubDate)}</pubDate>` : null,
          '    </item>',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0">',
      '  <channel>',
      `    <title>${escapeXml(channelTitle)}</title>`,
      `    <link>${escapeXml(baseUrl)}</link>`,
      `    <description>${escapeXml(channelDesc)}</description>`,
      `    <lastBuildDate>${escapeXml(new Date().toUTCString())}</lastBuildDate>`,
      itemsXml,
      '  </channel>',
      '</rss>',
    ].join('\n');

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  };
}
