import { field } from '../types/fields.js';
import type { CollectionHookFn } from '../types/hooks.js';
import type { RVCMSPlugin } from '../types/plugin.js';
import type { CollectionConfig } from '../types/schema.js';
import { definePlugin } from './define-plugin.js';

export interface ReadingTimePluginOptions {
  collections?: string[];
  sourceField?: string;
  targetField?: string;
  wordsPerMinute?: number;
}

export function extractPlainTextForReadingTime(
  value: unknown,
  defaultLocale?: string,
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    return value.replace(/<[^>]*>/g, ' ');
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => extractPlainTextForReadingTime(item, defaultLocale))
      .join(' ');
  }
  if (typeof value === 'object') {
    const node = value as Record<string, unknown>;
    const isProseMirrorNode =
      typeof node.type === 'string' ||
      typeof node.text === 'string' ||
      Array.isArray(node.content);

    if (isProseMirrorNode) {
      const parts: string[] = [];
      if (typeof node.text === 'string') {
        parts.push(node.text);
      }
      if (Array.isArray(node.content)) {
        parts.push(
          extractPlainTextForReadingTime(node.content, defaultLocale),
        );
      }
      return parts.join(' ');
    }

    // Localized map (e.g. { en: doc, id: doc }) — pick a single locale to avoid double-counting
    if (
      defaultLocale &&
      node[defaultLocale] !== undefined &&
      node[defaultLocale] !== null
    ) {
      const preferred = extractPlainTextForReadingTime(
        node[defaultLocale],
        defaultLocale,
      );
      if (preferred.trim()) return preferred;
    }
    for (const v of Object.values(node)) {
      if (v === null || v === undefined) continue;
      const text = extractPlainTextForReadingTime(v, defaultLocale);
      if (text.trim()) return text;
    }
  }
  return '';
}

export function estimateReadingTimeMinutes(
  value: unknown,
  wordsPerMinute = 200,
  defaultLocale?: string,
): number {
  const safeWpm =
    Number.isFinite(wordsPerMinute) && wordsPerMinute > 0
      ? wordsPerMinute
      : 200;
  const plain = extractPlainTextForReadingTime(value, defaultLocale).trim();
  if (!plain) return 0;
  const words = plain.split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.ceil(words / safeWpm));
}

export function readingTimePlugin(
  options: ReadingTimePluginOptions = {},
): RVCMSPlugin {
  const targetCollections = options.collections
    ? new Set(options.collections)
    : null;
  const sourceField = options.sourceField ?? 'content';
  const targetField = options.targetField ?? 'readingTimeMinutes';
  const wordsPerMinute = options.wordsPerMinute ?? 200;

  const createComputeHook = (
    defaultLocale?: string,
  ): CollectionHookFn<Record<string, unknown>, Record<string, unknown>> => {
    return ({ data, originalDoc }) => {
      if (sourceField in data) {
        return {
          ...data,
          [targetField]: estimateReadingTimeMinutes(
            data[sourceField],
            wordsPerMinute,
            defaultLocale,
          ),
        };
      }
      if (
        originalDoc &&
        sourceField in originalDoc &&
        (originalDoc[targetField] === null ||
          originalDoc[targetField] === undefined)
      ) {
        return {
          ...data,
          [targetField]: estimateReadingTimeMinutes(
            originalDoc[sourceField],
            wordsPerMinute,
            defaultLocale,
          ),
        };
      }
      return data;
    };
  };

  const augmentCollection = (
    col: CollectionConfig,
    defaultLocale?: string,
  ): CollectionConfig => {
    if (col.system) return col;
    const fieldNames = new Set(col.fields.map((f) => f.name));
    const shouldTarget = targetCollections
      ? targetCollections.has(col.slug)
      : fieldNames.has(sourceField);
    if (!shouldTarget) {
      return col;
    }

    const fields = fieldNames.has(targetField)
      ? col.fields
      : [
          ...col.fields,
          field.number(targetField, {
            label: 'Reading Time (min)',
            integer: true,
            min: 0,
            readOnly: true,
            admin: { position: 'sidebar' },
          }),
        ];

    return {
      ...col,
      fields,
      hooks: {
        ...col.hooks,
        beforeChange: [
          ...(col.hooks?.beforeChange ?? []),
          createComputeHook(defaultLocale),
        ],
      },
    };
  };

  return definePlugin({
    name: 'reading-time',
    version: '1.0.0',
    description:
      'Calculates estimated reading time in minutes from rich text or string fields.',
    extendConfig(config) {
      const defaultLocale = config.localization?.defaultLocale;
      const collections: CollectionConfig[] | undefined =
        config.collections?.map((col) => augmentCollection(col, defaultLocale));

      return {
        ...config,
        collections,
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
