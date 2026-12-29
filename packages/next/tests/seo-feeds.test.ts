import { createRVCMS, field, MemoryDatabaseAdapter } from '@rvcms/core';
import { describe, expect, it } from 'vitest';
import {
  createRVCMSRssHandler,
  generateRVCMSRobots,
  generateRVCMSSitemap,
} from '../src/seo/feeds.js';

const adminReq = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
  overrideAccess: true,
};

describe('SEO auto-feeds (sitemap, robots, rss)', () => {
  it('generates sitemap entries excluding drafts and canonical homePageSlug duplicate', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          drafts: true,
          access: { read: () => true },
          fields: [
            field.text('title', { required: true }),
            field.slug('slug', { from: 'title', unique: true }),
            field.textarea('excerpt'),
          ],
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          fields: [
            field.text('siteName'),
            field.text('tagline'),
            field.text('homePageSlug'),
          ],
        },
      ],
    });
    await cms.init();
    await cms.updateGlobal(
      'site_settings',
      { siteName: 'Acme & Co', tagline: 'News <Fast>', homePageSlug: 'hero' },
      { req: adminReq },
    );

    await cms.createContentType(
      {
        slug: 'pages',
        label: 'Page',
        drafts: true,
        publicRead: true,
        fields: [
          { name: 'title', type: 'text', required: true },
          { name: 'slug', type: 'slug', from: 'title', unique: true },
        ],
      },
      { req: adminReq },
    );

    await cms.create(
      'pages',
      { title: 'Hero', slug: 'hero', status: 'published' },
      { req: adminReq },
    );
    await cms.create(
      'pages',
      { title: 'About', slug: 'about', status: 'published' },
      { req: adminReq },
    );
    await cms.create(
      'pages',
      { title: 'Secret Draft', slug: 'secret', status: 'draft' },
      { req: adminReq },
    );

    await cms.create(
      'posts',
      {
        title: 'Launch <v1> & More',
        slug: 'launch-v1',
        excerpt: 'Big day & exciting news',
        status: 'published',
      },
      { req: adminReq },
    );
    await cms.create(
      'posts',
      { title: 'Unpublished', slug: 'draft-post', status: 'draft' },
      { req: adminReq },
    );

    const sitemap = await generateRVCMSSitemap(cms, {
      siteUrl: 'https://acme.test/',
    });
    const urls = sitemap.map((e) => e.url);
    expect(urls).toContain('https://acme.test/');
    expect(urls).toContain('https://acme.test/about');
    expect(urls).toContain('https://acme.test/posts/launch-v1');
    expect(urls).not.toContain('https://acme.test/hero');
    expect(urls).not.toContain('https://acme.test/secret');
    expect(urls).not.toContain('https://acme.test/posts/draft-post');

    const robots = generateRVCMSRobots({ siteUrl: 'https://acme.test' });
    expect(robots.sitemap).toBe('https://acme.test/sitemap.xml');
    expect(robots.rules[0]?.disallow).toEqual(['/admin', '/api']);

    const rssHandler = createRVCMSRssHandler(() => cms, {
      siteUrl: 'https://acme.test',
    });
    const rssRes = await rssHandler();
    expect(rssRes.status).toBe(200);
    expect(rssRes.headers.get('content-type')).toContain('application/rss+xml');
    const xml = await rssRes.text();
    expect(xml).toContain('<title>Acme &amp; Co</title>');
    expect(xml).toContain('<title>Launch &lt;v1&gt; &amp; More</title>');
    expect(xml).toContain('https://acme.test/posts/launch-v1');
    expect(xml).not.toContain('draft-post');

    await cms.close();
  });
});
