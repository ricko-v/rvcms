import { describe, expect, it } from 'vitest';
import {
  ValidationError,
  buildCollectionSchema,
  buildGlobalSchema,
  field,
  validateWithSchema,
  type CollectionConfig,
} from '../src/index.js';

const kitchenSinkCollection: CollectionConfig = {
  slug: 'articles',
  fields: [
    field.text('title', { required: true, minLength: 3, maxLength: 50 }),
    field.text('code', { pattern: '^[A-Z]+-\\d+$' }),
    field.textarea('summary', { maxLength: 200 }),
    field.richtext('body', { format: 'tiptap-json', required: true }),
    field.richtext('markdownBody', { format: 'markdown' }),
    field.number('views', { integer: true, min: 0, max: 1000, defaultValue: 0 }),
    field.boolean('featured', { defaultValue: false }),
    field.date('publishedAt', { includeTime: true }),
    field.select('category', {
      required: true,
      options: [
        { label: 'Tech', value: 'tech' },
        { label: 'News', value: 'news' },
      ],
    }),
    field.select('tags', {
      multiple: true,
      options: [
        { label: 'Next.js', value: 'nextjs' },
        { label: 'AntD', value: 'antd' },
      ],
    }),
    field.slug('slug', { from: 'title', required: true }),
    field.media('cover'),
    field.relation('authors', { relationTo: 'users', multiple: true }),
    field.json('meta'),
    field.array('links', {
      minItems: 1,
      maxItems: 3,
      fields: [
        field.text('label', { required: true }),
        field.text('url', { required: true }),
      ],
    }),
    field.blocks('layout', {
      blocks: [
        {
          type: 'hero',
          fields: [field.text('heading', { required: true })],
        },
        {
          type: 'cta',
          fields: [
            field.text('label', { required: true }),
            field.text('href', { required: true }),
          ],
        },
      ],
    }),
  ],
};

describe('Zod schema generator', () => {
  it('validates all 13 field types in create mode and applies defaults', () => {
    const schema = buildCollectionSchema(kitchenSinkCollection, 'create');
    const parsed = validateWithSchema(schema, {
      title: 'Hello World',
      code: 'ART-42',
      summary: 'Short intro',
      body: { type: 'doc', content: [] },
      markdownBody: '# Title',
      publishedAt: new Date('2026-12-26T10:00:00.000Z'),
      category: 'tech',
      tags: ['nextjs', 'antd'],
      slug: 'hello-world',
      cover: 'media-1',
      authors: ['user-1'],
      meta: { og: true, nested: [1, 2, 3] },
      links: [{ label: 'Docs', url: 'https://example.com' }],
      layout: [
        { blockType: 'hero', heading: 'Welcome' },
        { blockType: 'cta', label: 'Start', href: '/start' },
      ],
    });

    expect(parsed.views).toBe(0);
    expect(parsed.featured).toBe(false);
    expect(parsed.status).toBe('draft');
    expect(parsed.publishedAt).toBe('2026-12-26T10:00:00.000Z');
  });

  it('rejects invalid values with structured ValidationError issues', () => {
    const schema = buildCollectionSchema(kitchenSinkCollection, 'create');

    try {
      validateWithSchema(schema, {
        title: 'Hi',
        code: 'bad',
        body: { type: 'not-doc' },
        views: 1.5,
        category: 'invalid',
        slug: 'Bad Slug!',
        links: [],
      });
      expect.unreachable('Should have thrown ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const validationErr = err as ValidationError;
      const paths = validationErr.issues.map((i) => i.path);
      expect(paths).toEqual(
        expect.arrayContaining([
          'title',
          'code',
          'body',
          'views',
          'category',
          'slug',
          'links',
        ]),
      );
    }
  });

  it('makes fields optional and skips defaults in update mode', () => {
    const schema = buildCollectionSchema(kitchenSinkCollection, 'update');
    const parsed = validateWithSchema(schema, { title: 'Updated Title' });
    expect(parsed).toEqual({ title: 'Updated Title' });
    expect(parsed.views).toBeUndefined();
    expect(parsed.status).toBeUndefined();
  });

  it('supports blocks field with a single block definition', () => {
    const singleBlockCollection: CollectionConfig = {
      slug: 'pages',
      fields: [
        field.blocks('sections', {
          blocks: [
            {
              type: 'banner',
              fields: [field.text('text', { required: true })],
            },
          ],
        }),
      ],
    };

    const schema = buildCollectionSchema(singleBlockCollection, 'create');
    const parsed = validateWithSchema(schema, {
      sections: [{ blockType: 'banner', text: 'Sale' }],
    });
    expect(parsed.sections).toEqual([{ blockType: 'banner', text: 'Sale' }]);

    expect(() =>
      validateWithSchema(schema, {
        sections: [{ blockType: 'other', text: 'No' }],
      }),
    ).toThrow(ValidationError);
  });

  it('validates global schemas in partial update mode', () => {
    const schema = buildGlobalSchema({
      slug: 'site_settings',
      fields: [
        field.text('siteName', { required: true, minLength: 2 }),
        field.boolean('maintenanceMode', { defaultValue: false }),
      ],
    });
    expect(validateWithSchema(schema, { maintenanceMode: true })).toEqual({
      maintenanceMode: true,
    });
  });

  it('validates and preserves optional _style metadata on blocks while rejecting invalid colors/enums', () => {
    const schema = buildCollectionSchema(kitchenSinkCollection, 'create');
    const valid = validateWithSchema(schema, {
      title: 'Styled Page',
      body: { type: 'doc', content: [] },
      category: 'tech',
      slug: 'styled-page',
      layout: [
        {
          blockType: 'hero',
          heading: 'Hello',
          _style: {
            bgColor: '#111827',
            textColor: '#f8fafc',
            accentColor: '#38bdf8',
            paddingY: 'spacious',
            align: 'center',
            hidden: true,
          },
        },
      ],
    });
    expect((valid.layout as Array<Record<string, unknown>>)[0]?._style).toEqual({
      bgColor: '#111827',
      textColor: '#f8fafc',
      accentColor: '#38bdf8',
      paddingY: 'spacious',
      align: 'center',
      hidden: true,
    });

    expect(() =>
      validateWithSchema(schema, {
        title: 'Bad Style',
        body: { type: 'doc', content: [] },
        category: 'tech',
        slug: 'bad-style',
        layout: [
          {
            blockType: 'hero',
            heading: 'Oops',
            _style: { bgColor: 'red; background:url(evil)' },
          },
        ],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateWithSchema(schema, {
        title: 'Bad Padding',
        body: { type: 'doc', content: [] },
        category: 'tech',
        slug: 'bad-padding',
        layout: [
          {
            blockType: 'hero',
            heading: 'Oops',
            _style: { paddingY: 'huge' },
          },
        ],
      }),
    ).toThrow(ValidationError);
  });
});
