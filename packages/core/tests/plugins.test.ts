import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  createRVCMS,
  defineConfig,
  definePlugin,
  estimateReadingTimeMinutes,
  field,
  generateOpenApiSpec,
  matchPluginRoute,
  MemoryDatabaseAdapter,
  normalizePluginRoutePath,
  readingTimePlugin,
  seoFieldsPlugin,
} from '../src/index.js';

describe('Plugin Architecture', () => {
  it('validates plugin names and route definitions', () => {
    expect(() =>
      createRVCMS(
        defineConfig({
          db: new MemoryDatabaseAdapter(),
          plugins: [definePlugin({ name: 'Invalid Name!' })],
        }),
      ),
    ).toThrow(ConfigError);

    expect(() =>
      createRVCMS(
        defineConfig({
          db: new MemoryDatabaseAdapter(),
          plugins: [
            definePlugin({ name: 'dup' }),
            definePlugin({ name: 'dup' }),
          ],
        }),
      ),
    ).toThrow(ConfigError);

    expect(() =>
      createRVCMS(
        defineConfig({
          db: new MemoryDatabaseAdapter(),
          plugins: [
            definePlugin({
              name: 'bad-route',
              routes: [
                {
                  method: 'GET',
                  path: '/../secret',
                  handler: () => new Response('nope'),
                },
              ],
            }),
          ],
        }),
      ),
    ).toThrow(ConfigError);

    expect(() =>
      createRVCMS(
        defineConfig({
          db: new MemoryDatabaseAdapter(),
          plugins: [
            definePlugin({
              name: 'dup-route',
              routes: [
                {
                  method: 'GET',
                  path: '/ping/',
                  handler: () => new Response('1'),
                },
                {
                  method: 'GET',
                  path: 'ping',
                  handler: () => new Response('2'),
                },
              ],
            }),
          ],
        }),
      ),
    ).toThrow(ConfigError);

    expect(normalizePluginRoutePath('/health//check/')).toBe('/health/check');
    expect(normalizePluginRoutePath('/')).toBe('/');
    expect(
      matchPluginRoute(
        [
          { method: '*', path: '/items/:id', handler: () => new Response('w') },
          {
            method: 'GET',
            path: '/items/:id',
            handler: () => new Response('g'),
          },
        ],
        'GET',
        ['items', 'abc%20123'],
      )?.params,
    ).toEqual({ id: 'abc 123' });

    expect(
      matchPluginRoute(
        [{ method: 'GET', path: '/items/:id', handler: () => new Response('g') }],
        'GET',
        ['items', '%2e%2e'],
      ),
    ).toBeNull();
  });

  it('chains extendConfig plugins to add collections, globals, and fields', async () => {
    const addCollectionPlugin = definePlugin({
      name: 'announcements',
      version: '0.2.0',
      description: 'Adds announcements collection and banner global.',
      extendConfig(cfg) {
        return {
          ...cfg,
          collections: [
            ...(cfg.collections ?? []),
            {
              slug: 'announcements',
              label: 'Announcement',
              fields: [field.text('title', { required: true })],
            },
          ],
          globals: [
            ...(cfg.globals ?? []),
            {
              slug: 'banner',
              label: 'Banner',
              fields: [field.text('message')],
            },
          ],
        };
      },
      routes: [
        {
          method: 'GET',
          path: '/items/:id',
          summary: 'Inspect item',
          requireAuth: true,
          handler: ({ params }) =>
            new Response(JSON.stringify({ id: params.id })),
        },
      ],
    });

    const addBadgeFieldPlugin = definePlugin({
      name: 'badges',
      extendConfig(cfg) {
        return {
          ...cfg,
          collections: (cfg.collections ?? []).map((col) =>
            col.slug === 'announcements'
              ? {
                  ...col,
                  fields: [...col.fields, field.text('badge')],
                }
              : col,
          ),
        };
      },
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [addCollectionPlugin, addBadgeFieldPlugin],
      }),
    );
    await cms.init();

    const doc = await cms.create(
      'announcements',
      { title: 'v0.2 released', badge: 'NEW' },
      { req: { user: null, overrideAccess: true } },
    );
    expect(doc.title).toBe('v0.2 released');
    expect(doc.badge).toBe('NEW');

    const updatedBanner = await cms.updateGlobal(
      'banner',
      { message: 'Welcome!' },
      { req: { user: null, overrideAccess: true } },
    );
    expect(updatedBanner.message).toBe('Welcome!');

    const summary = cms.getSchemaSummary();
    expect(summary.plugins).toHaveLength(2);
    expect(summary.plugins[0]).toMatchObject({
      name: 'announcements',
      version: '0.2.0',
      routes: [
        {
          method: 'GET',
          path: '/items/:id',
          summary: 'Inspect item',
          requireAuth: true,
        },
      ],
    });

    const diag = await cms.getSystemDiagnostics({
      req: { user: null, overrideAccess: true },
    });
    expect(diag.plugins).toHaveLength(2);

    const spec = generateOpenApiSpec(cms.config) as {
      paths: Record<string, { get?: { tags?: string[]; parameters?: Array<{ name: string }> } }>;
    };
    const pluginPath = spec.paths['/plugins/announcements/items/{id}'];
    expect(pluginPath?.get?.tags).toEqual(['Plugins']);
    expect(pluginPath?.get?.parameters?.[0]?.name).toBe('id');

    await cms.close();
  });

  it('runs onInit in registration order and onClose in LIFO order', async () => {
    const events: string[] = [];

    const first = definePlugin({
      name: 'first',
      onInit: async () => {
        events.push('init:first');
      },
      onClose: async () => {
        events.push('close:first');
      },
    });
    const second = definePlugin({
      name: 'second',
      onInit: async () => {
        events.push('init:second');
      },
      onClose: async () => {
        events.push('close:second');
      },
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [first, second],
      }),
    );

    await cms.init();
    expect(events).toEqual(['init:first', 'init:second']);

    await cms.close();
    expect(events).toEqual([
      'init:first',
      'init:second',
      'close:second',
      'close:first',
    ]);
  });

  it('supports built-in seoFieldsPlugin idempotently', async () => {
    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        collections: [
          {
            slug: 'posts',
            fields: [
              field.text('title', { required: true }),
              field.text('excerpt'),
              field.text('metaTitle', { label: 'Custom SEO Title' }),
            ],
          },
          {
            slug: 'notes',
            fields: [field.text('title')],
          },
        ],
        plugins: [seoFieldsPlugin({ collections: ['posts'] })],
      }),
    );
    await cms.init();

    const postsCol = cms.config.collectionMap.get('posts')!;
    const metaTitleFields = postsCol.fields.filter((f) => f.name === 'metaTitle');
    expect(metaTitleFields).toHaveLength(1);
    expect(metaTitleFields[0]?.label).toBe('Custom SEO Title');
    expect(postsCol.fields.some((f) => f.name === 'metaDescription')).toBe(true);
    expect(postsCol.fields.some((f) => f.name === 'ogImage')).toBe(true);
    expect(postsCol.fields.some((f) => f.name === 'noIndex')).toBe(true);

    const notesCol = cms.config.collectionMap.get('notes')!;
    expect(notesCol.fields.some((f) => f.name === 'metaTitle')).toBe(false);

    const autoFilled = await cms.create(
      'posts',
      { title: 'Hello SEO', excerpt: 'Short summary for meta.' },
      { req: { user: null, overrideAccess: true } },
    );
    expect(autoFilled.metaTitle).toBe('Hello SEO');
    expect(autoFilled.metaDescription).toBe('Short summary for meta.');

    const explicit = await cms.create(
      'posts',
      {
        title: 'Ignored Title',
        excerpt: 'Ignored excerpt',
        metaTitle: 'Explicit Title',
        metaDescription: 'Explicit Desc',
      },
      { req: { user: null, overrideAccess: true } },
    );
    expect(explicit.metaTitle).toBe('Explicit Title');
    expect(explicit.metaDescription).toBe('Explicit Desc');

    await cms.close();
  });

  it('supports built-in readingTimePlugin for TipTap JSON and HTML text', async () => {
    const tiptapDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: Array(410).fill('word').join(' ') }],
        },
      ],
    };

    expect(estimateReadingTimeMinutes(tiptapDoc, 200)).toBe(3);
    expect(estimateReadingTimeMinutes('<p>Hello <b>world</b></p>', 200)).toBe(1);
    expect(estimateReadingTimeMinutes('', 200)).toBe(0);

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        collections: [
          {
            slug: 'articles',
            fields: [
              field.text('title', { required: true }),
              field.richtext('content'),
            ],
          },
          {
            slug: 'tags',
            fields: [field.text('name', { required: true })],
          },
        ],
        plugins: [readingTimePlugin({ wordsPerMinute: 200 })],
      }),
    );
    await cms.init();

    const articlesCol = cms.config.collectionMap.get('articles')!;
    expect(
      articlesCol.fields.some((f) => f.name === 'readingTimeMinutes'),
    ).toBe(true);
    const tagsCol = cms.config.collectionMap.get('tags')!;
    expect(tagsCol.fields.some((f) => f.name === 'readingTimeMinutes')).toBe(
      false,
    );

    const created = await cms.create(
      'articles',
      { title: 'Long Read', content: tiptapDoc },
      { req: { user: null, overrideAccess: true } },
    );
    expect(created.readingTimeMinutes).toBe(3);

    await cms.close();
  });

  it('handles localized fields without double-counting and augments dynamic content types', async () => {
    const makeDoc = (wordCount: number) => ({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: Array(wordCount).fill('word').join(' ') }],
        },
      ],
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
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
            slug: 'posts',
            fields: [
              field.text('title', { required: true, localized: true }),
              field.textarea('excerpt', { localized: true }),
              field.richtext('content', { localized: true }),
            ],
          },
        ],
        plugins: [
          seoFieldsPlugin({ collections: ['posts', 'pages'] }),
          readingTimePlugin({ collections: ['posts'], wordsPerMinute: 200 }),
        ],
      }),
    );
    await cms.init();

    // Localized create: 250 words in EN + 250 words in ID should count as 2 min (not 3 min double-counted!)
    const createdPost = await cms.create(
      'posts',
      {
        title: { en: 'Hello World', id: 'Halo Dunia' },
        excerpt: { en: 'English summary', id: 'Ringkasan Indonesia' },
        content: { en: makeDoc(250), id: makeDoc(250) },
      },
      { req: { user: null, overrideAccess: true }, locale: 'all' },
    );
    expect(createdPost.metaTitle).toBe('Hello World');
    expect(createdPost.metaDescription).toBe('English summary');
    expect(createdPost.readingTimeMinutes).toBe(2);

    // Localized update with blank meta fields should re-populate them and recompute reading time
    const updatedPost = await cms.update(
      'posts',
      createdPost.id,
      {
        metaTitle: '',
        metaDescription: '',
        content: { en: makeDoc(420), id: makeDoc(420) },
      },
      { req: { user: null, overrideAccess: true }, locale: 'all' },
    );
    expect(updatedPost.metaTitle).toBe('Hello World');
    expect(updatedPost.metaDescription).toBe('English summary');
    expect(updatedPost.readingTimeMinutes).toBe(3);

    // Dynamic Content Type (Schema Studio collection like "pages")
    await cms.createContentType(
      {
        slug: 'pages',
        label: 'Page',
        pluralLabel: 'Pages',
        fields: [{ name: 'title', type: 'text', required: true }],
      },
      { req: { user: null, overrideAccess: true } },
    );

    const pagesCol = cms.config.collectionMap.get('pages')!;
    expect(pagesCol.fields.some((f) => f.name === 'metaTitle')).toBe(true);
    expect(pagesCol.fields.some((f) => f.name === 'metaDescription')).toBe(true);
    expect(pagesCol.fields.some((f) => f.name === 'ogImage')).toBe(true);
    expect(pagesCol.fields.some((f) => f.name === 'noIndex')).toBe(true);

    const dynamicPage = await cms.create(
      'pages',
      { title: 'Landing Page' },
      { req: { user: null, overrideAccess: true } },
    );
    expect(dynamicPage.metaTitle).toBe('Landing Page');

    await cms.close();
  });
});
