import { field } from '../types/fields.js';
import type { FieldDefinition } from '../types/fields.js';
import type { CollectionHookFn } from '../types/hooks.js';
import type { RVCMSPlugin } from '../types/plugin.js';
import type { CollectionConfig, GlobalConfig } from '../types/schema.js';
import { definePlugin } from './define-plugin.js';

export interface SeoFieldsPluginOptions {
  collections?: string[];
  globals?: string[];
  autoPopulateMetaTitle?: boolean;
  titleField?: string;
  autoPopulateMetaDescription?: boolean;
  excerptField?: string;
}

function buildSeoFields(): FieldDefinition[] {
  return [
    field.text('metaTitle', {
      label: 'Meta Title',
      maxLength: 160,
      admin: { position: 'sidebar' },
    }),
    field.textarea('metaDescription', {
      label: 'Meta Description',
      maxLength: 320,
      rows: 3,
      admin: { position: 'sidebar' },
    }),
    field.media('ogImage', {
      label: 'OG / Social Image',
      mimeTypes: ['image/*'],
      admin: { position: 'sidebar' },
    }),
    field.boolean('noIndex', {
      label: 'No Index (Hide from search engines)',
      defaultValue: false,
      admin: { position: 'sidebar' },
    }),
  ];
}

function mergeMissingSeoFields(existing: FieldDefinition[]): FieldDefinition[] {
  const existingNames = new Set(existing.map((f) => f.name));
  const additions = buildSeoFields().filter((f) => !existingNames.has(f.name));
  if (additions.length === 0) return existing;
  return [...existing, ...additions];
}

function isBlankString(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

function extractStringCandidate(
  value: unknown,
  defaultLocale?: string,
): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (
      defaultLocale &&
      typeof obj[defaultLocale] === 'string' &&
      obj[defaultLocale].trim()
    ) {
      return obj[defaultLocale].trim();
    }
    for (const v of Object.values(obj)) {
      if (typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
  }
  return null;
}

export function seoFieldsPlugin(
  options: SeoFieldsPluginOptions = {},
): RVCMSPlugin {
  const targetCollections = options.collections
    ? new Set(options.collections)
    : null;
  const targetGlobals = options.globals ? new Set(options.globals) : null;
  const autoTitle = options.autoPopulateMetaTitle !== false;
  const titleField = options.titleField ?? 'title';
  const autoDesc = options.autoPopulateMetaDescription !== false;
  const excerptField = options.excerptField ?? 'excerpt';

  const createAutoPopulateHook = (
    defaultLocale?: string,
  ): CollectionHookFn<Record<string, unknown>, Record<string, unknown>> => {
    return ({ data, originalDoc, operation }) => {
      let next = data;

      if (autoTitle) {
        const shouldPopulateTitle =
          'metaTitle' in data
            ? isBlankString(data.metaTitle)
            : operation === 'create' || isBlankString(originalDoc?.metaTitle);
        if (shouldPopulateTitle) {
          const candidate =
            extractStringCandidate(data[titleField], defaultLocale) ??
            extractStringCandidate(originalDoc?.[titleField], defaultLocale);
          if (candidate) {
            next = { ...next, metaTitle: candidate.slice(0, 160) };
          }
        }
      }

      if (autoDesc) {
        const shouldPopulateDesc =
          'metaDescription' in data
            ? isBlankString(data.metaDescription)
            : operation === 'create' ||
              isBlankString(originalDoc?.metaDescription);
        if (shouldPopulateDesc) {
          const candidate =
            extractStringCandidate(data[excerptField], defaultLocale) ??
            extractStringCandidate(originalDoc?.[excerptField], defaultLocale);
          if (candidate) {
            next = { ...next, metaDescription: candidate.slice(0, 320) };
          }
        }
      }

      return next;
    };
  };

  const augmentCollection = (
    col: CollectionConfig,
    defaultLocale?: string,
  ): CollectionConfig => {
    if (col.system) return col;
    if (targetCollections && !targetCollections.has(col.slug)) {
      return col;
    }
    const fields = mergeMissingSeoFields(col.fields);
    const existingHooks = col.hooks?.beforeChange ?? [];
    return {
      ...col,
      fields,
      hooks: {
        ...col.hooks,
        beforeChange:
          autoTitle || autoDesc
            ? [...existingHooks, createAutoPopulateHook(defaultLocale)]
            : existingHooks,
      },
    };
  };

  return definePlugin({
    name: 'seo-fields',
    version: '1.0.0',
    description:
      'Injects SEO metadata fields (metaTitle, metaDescription, ogImage, noIndex) and auto-populates blank meta fields.',
    extendConfig(config) {
      const defaultLocale = config.localization?.defaultLocale;
      const collections: CollectionConfig[] | undefined =
        config.collections?.map((col) => augmentCollection(col, defaultLocale));

      const globals: GlobalConfig[] | undefined =
        targetGlobals && config.globals
          ? config.globals.map((g) => {
              if (!targetGlobals.has(g.slug)) return g;
              return {
                ...g,
                fields: mergeMissingSeoFields(g.fields),
              };
            })
          : config.globals;

      return {
        ...config,
        collections,
        globals,
      };
    },
    extendCollection(collection, resolvedConfig) {
      return augmentCollection(
        collection,
        resolvedConfig.localization?.defaultLocale,
      );
    },
  });
}
