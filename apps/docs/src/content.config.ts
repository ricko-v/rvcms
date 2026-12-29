import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const docSchema = z
  .object({
    title: z.string().optional(),
    description: z.string().optional(),
  })
  .passthrough();

const docs = defineCollection({
  loader: glob({ pattern: '*.md', base: '../../docs' }),
  schema: docSchema,
});

const changelog = defineCollection({
  loader: glob({ pattern: 'CHANGELOG.md', base: '../..' }),
  schema: docSchema,
});

export const collections = { docs, changelog };
