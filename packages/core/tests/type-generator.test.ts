import { describe, expect, it } from 'vitest';
import {
  MemoryDatabaseAdapter,
  field,
  generateTypesFromSchema,
  resolveConfig,
} from '../src/index.js';

describe('generateTypesFromSchema', () => {
  it('generates accurate TypeScript interfaces for all 13 field types and globals', () => {
    const schema = resolveConfig({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [
            field.text('title', { required: true }),
            field.textarea('summary'),
            field.richtext('content', { format: 'tiptap-json', required: true }),
            field.richtext('markdown', { format: 'markdown' }),
            field.number('views', { integer: true }),
            field.boolean('featured', { required: true }),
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
                { label: 'Next', value: 'next' },
                { label: 'CMS', value: 'cms' },
              ],
            }),
            field.slug('slug', { from: 'title', required: true }),
            field.media('cover'),
            field.media('gallery', { multiple: true }),
            field.relation('author', { relationTo: 'users', required: true }),
            field.relation('reviewers', { relationTo: 'users', multiple: true }),
            field.json('meta'),
            field.array('links', {
              fields: [
                field.text('label', { required: true }),
                field.text('url', { required: true }),
              ],
            }),
            field.blocks('layout', {
              blocks: [
                { type: 'hero', fields: [field.text('heading', { required: true })] },
                { type: 'cta', fields: [field.text('href', { required: true })] },
              ],
            }),
          ],
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          fields: [
            field.text('siteName', { required: true }),
            field.boolean('maintenanceMode'),
          ],
        },
      ],
    });

    const output = generateTypesFromSchema(schema);

    expect(output).toContain("import type { BaseDocument } from '@rvcms/core';");
    expect(output).toContain('export interface PostsDoc extends BaseDocument');
    expect(output).toContain("status: 'draft' | 'published';");
    expect(output).toContain('title: string;');
    expect(output).toContain('summary?: string | null;');
    expect(output).toContain('content: Record<string, unknown>;');
    expect(output).toContain('markdown?: string | null;');
    expect(output).toContain('views?: number | null;');
    expect(output).toContain('featured: boolean;');
    expect(output).toContain("category: 'tech' | 'news';");
    expect(output).toContain("tags?: Array<'next' | 'cms'> | null;");
    expect(output).toContain('gallery?: string[] | null;');
    expect(output).toContain('author: string;');
    expect(output).toContain('reviewers?: string[] | null;');
    expect(output).toContain('meta?: unknown | null;');
    expect(output).toContain("blockType: 'hero';");
    expect(output).toContain("blockType: 'cta';");
    expect(output).toContain('export interface SiteSettingsGlobal');
    expect(output).toContain('posts: PostsDoc;');
    expect(output).toContain('site_settings: SiteSettingsGlobal;');
    expect(output).not.toContain('export interface UsersDoc');

    const withSystem = generateTypesFromSchema(schema, {
      includeSystemCollections: true,
    });
    expect(withSystem).toContain('export interface UsersDoc');
    expect(withSystem).toContain('export interface MediaDoc');
  });
});
