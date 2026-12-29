import { ConfigError } from '../errors.js';
import type {
  AdminThemePreset,
  ResolvedConfig,
  ResolvedLocalizationConfig,
  RVCMSConfig,
} from '../types/config.js';
import type { FieldDefinition } from '../types/fields.js';
import type { CollectionConfig, GlobalConfig } from '../types/schema.js';
import {
  SYSTEM_COLLECTION_SLUGS,
  SYSTEM_COLLECTIONS,
} from './system-collections.js';

const SLUG_REGEX = /^[a-z][a-z0-9_-]*$/;

export const DEFAULT_THEME_PRESETS: Record<string, AdminThemePreset> = {
  light: {
    label: 'Studio Light',
    algorithms: ['light'],
    token: {
      colorPrimary: '#0f766e',
      colorBgLayout: '#f4f6f5',
      colorBgContainer: '#ffffff',
      borderRadius: 8,
    },
  },
  dark: {
    label: 'Obsidian Dark',
    algorithms: ['dark'],
    token: {
      colorPrimary: '#2dd4bf',
      colorBgLayout: '#0b0e11',
      colorBgContainer: '#12161c',
      colorBgElevated: '#181d25',
      borderRadius: 8,
    },
  },
  compact: {
    label: 'Studio Compact',
    algorithms: ['light', 'compact'],
    token: {
      colorPrimary: '#0f766e',
      borderRadius: 6,
    },
  },
  editorial: {
    label: 'Warm Paper',
    algorithms: ['light'],
    token: {
      colorPrimary: '#c2410c',
      colorBgLayout: '#f6f1e9',
      colorBgContainer: '#fdfaf5',
      colorBgElevated: '#fdfaf5',
      colorBorder: '#e2d9cb',
      colorBorderSecondary: '#ebe4d8',
      borderRadius: 6,
    },
  },
};

export function defineConfig(config: RVCMSConfig): RVCMSConfig {
  return config;
}

function validateSlug(slug: string, kind: 'collection' | 'global'): void {
  if (!SLUG_REGEX.test(slug)) {
    throw new ConfigError(
      `Invalid ${kind} slug "${slug}". Slugs must match ${SLUG_REGEX.source}.`,
    );
  }
}

function validateFieldNames(
  fields: FieldDefinition[],
  contextLabel: string,
): void {
  const seen = new Set<string>();

  for (const f of fields) {
    if (!f.name || typeof f.name !== 'string') {
      throw new ConfigError(
        `Field in ${contextLabel} is missing a valid name.`,
      );
    }
    if (seen.has(f.name)) {
      throw new ConfigError(
        `Duplicate field name "${f.name}" in ${contextLabel}.`,
      );
    }
    seen.add(f.name);

    if (f.type === 'array') {
      validateFieldNames(f.fields, `${contextLabel}.${f.name}[]`);
    } else if (f.type === 'blocks') {
      const seenBlockTypes = new Set<string>();
      for (const block of f.blocks) {
        if (!block.type) {
          throw new ConfigError(
            `Block in ${contextLabel}.${f.name} is missing a type.`,
          );
        }
        if (seenBlockTypes.has(block.type)) {
          throw new ConfigError(
            `Duplicate block type "${block.type}" in ${contextLabel}.${f.name}.`,
          );
        }
        seenBlockTypes.add(block.type);
        validateFieldNames(
          block.fields,
          `${contextLabel}.${f.name}[${block.type}]`,
        );
      }
    }
  }
}

function validateFieldReferences(
  fields: FieldDefinition[],
  siblingFieldNames: Set<string>,
  allCollectionSlugs: Set<string>,
  contextLabel: string,
): void {
  for (const f of fields) {
    if (f.type === 'relation') {
      if (!allCollectionSlugs.has(f.relationTo)) {
        throw new ConfigError(
          `Field "${contextLabel}.${f.name}" references unknown collection "${f.relationTo}".`,
        );
      }
    } else if (f.type === 'slug' && f.from !== undefined) {
      if (!siblingFieldNames.has(f.from)) {
        throw new ConfigError(
          `Slug field "${contextLabel}.${f.name}" references unknown source field "${f.from}".`,
        );
      }
    } else if (f.type === 'array') {
      const childNames = new Set(f.fields.map((cf) => cf.name));
      validateFieldReferences(
        f.fields,
        childNames,
        allCollectionSlugs,
        `${contextLabel}.${f.name}[]`,
      );
    } else if (f.type === 'blocks') {
      for (const block of f.blocks) {
        const blockFieldNames = new Set(block.fields.map((bf) => bf.name));
        validateFieldReferences(
          block.fields,
          blockFieldNames,
          allCollectionSlugs,
          `${contextLabel}.${f.name}[${block.type}]`,
        );
      }
    }
  }
}

export function resolveConfig(config: RVCMSConfig): ResolvedConfig {
  if (!config.db) {
    throw new ConfigError('A database adapter ("db") is required in config.');
  }

  const userCollections = config.collections ?? [];
  const globals: GlobalConfig[] = config.globals ?? [];

  const userCollectionSlugs = new Set<string>();
  for (const col of userCollections) {
    validateSlug(col.slug, 'collection');
    if (SYSTEM_COLLECTION_SLUGS.has(col.slug)) {
      throw new ConfigError(
        `Collection slug "${col.slug}" is reserved for a built-in system collection.`,
      );
    }
    if (userCollectionSlugs.has(col.slug)) {
      throw new ConfigError(`Duplicate collection slug "${col.slug}".`);
    }
    userCollectionSlugs.add(col.slug);
    validateFieldNames(col.fields, `collection "${col.slug}"`);
  }

  const globalSlugs = new Set<string>();
  for (const g of globals) {
    validateSlug(g.slug, 'global');
    if (globalSlugs.has(g.slug)) {
      throw new ConfigError(`Duplicate global slug "${g.slug}".`);
    }
    globalSlugs.add(g.slug);
    validateFieldNames(g.fields, `global "${g.slug}"`);
  }

  const collections: CollectionConfig[] = [
    ...SYSTEM_COLLECTIONS.map((sc) => ({ ...sc, fields: [...sc.fields] })),
    ...userCollections,
  ];

  const allCollectionSlugs = new Set(collections.map((c) => c.slug));

  for (const col of collections) {
    const fieldNames = new Set(col.fields.map((f) => f.name));
    validateFieldReferences(
      col.fields,
      fieldNames,
      allCollectionSlugs,
      `collection "${col.slug}"`,
    );
  }

  for (const g of globals) {
    const fieldNames = new Set(g.fields.map((f) => f.name));
    validateFieldReferences(
      g.fields,
      fieldNames,
      allCollectionSlugs,
      `global "${g.slug}"`,
    );
  }

  const collectionMap = new Map<string, CollectionConfig>(
    collections.map((c) => [c.slug, c]),
  );
  const globalMap = new Map<string, GlobalConfig>(
    globals.map((g) => [g.slug, g]),
  );

  const mergedPresets: Record<string, AdminThemePreset> = {
    ...DEFAULT_THEME_PRESETS,
    ...(config.admin?.theme?.presets ?? {}),
  };
  const defaultTheme = config.admin?.theme?.defaultTheme ?? 'light';
  if (!mergedPresets[defaultTheme]) {
    throw new ConfigError(
      `Admin defaultTheme "${defaultTheme}" does not match any configured theme preset.`,
    );
  }

  let localization: ResolvedLocalizationConfig | undefined;
  if (config.localization) {
    const { locales, defaultLocale, fallback } = config.localization;
    if (!Array.isArray(locales) || locales.length === 0) {
      throw new ConfigError(
        'localization.locales must contain at least one locale definition.',
      );
    }
    const seenCodes = new Set<string>();
    for (const loc of locales) {
      const code = loc.code?.trim();
      if (!code) {
        throw new ConfigError('Each locale in localization.locales must have a non-empty code.');
      }
      if (seenCodes.has(code)) {
        throw new ConfigError(`Duplicate locale code "${code}" in localization.locales.`);
      }
      seenCodes.add(code);
    }
    if (!seenCodes.has(defaultLocale)) {
      throw new ConfigError(
        `localization.defaultLocale "${defaultLocale}" must match one of localization.locales.`,
      );
    }
    localization = {
      locales: locales.map((l) => ({ code: l.code.trim(), label: l.label })),
      defaultLocale,
      fallback: fallback !== false,
    };
  }

  return {
    collections,
    globals,
    collectionMap,
    globalMap,
    localization,
    db: config.db,
    storage: config.storage,
    email: config.email,
    webhookFetch: config.webhookFetch,
    allowPrivateWebhookUrls: config.allowPrivateWebhookUrls === true,
    admin: {
      basePath: config.admin?.basePath ?? '/admin',
      branding: {
        title: config.admin?.branding?.title ?? 'rvcms',
        logo: config.admin?.branding?.logo,
        favicon: config.admin?.branding?.favicon,
      },
      theme: {
        defaultTheme,
        allowUserSwitch: config.admin?.theme?.allowUserSwitch ?? true,
        presets: mergedPresets,
      },
    },
    auth: {
      secret: config.auth?.secret,
      sessionTtlSeconds: config.auth?.sessionTtlSeconds ?? 60 * 60 * 24 * 7,
      cookieName: config.auth?.cookieName ?? 'rvcms_session',
    },
    auditLog: config.auditLog !== false,
  };
}
