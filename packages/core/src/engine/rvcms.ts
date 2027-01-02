import type { z } from 'zod';
import { AuthService } from '../auth/auth-service.js';
import { EmailService } from '../email/email-service.js';
import { signWebhookPayload } from '../hooks/webhooks.js';
import {
  assertPublicWebhookDns,
  validateWebhookUrl,
} from '../security/url-safety.js';
import {
  ConfigError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  type ValidationIssue,
} from '../errors.js';
import { MediaService } from '../media/media-service.js';
import {
  matchesWhere,
  mergeWhereClauses,
  normalizeFindQuery,
} from '../query/normalize.js';
import { normalizePluginRoutePath } from '../plugins/define-plugin.js';
import { resolveConfig } from '../schema/config.js';
import { SYSTEM_COLLECTION_SLUGS } from '../schema/system-collections.js';
import type { DatabaseAdapter, StorageAdapter } from '../types/adapters.js';
import type {
  AccessFn,
  RequestContext,
  RolePermissions,
  SystemPermissionKey,
} from '../types/access.js';
import { SYSTEM_PERMISSION_KEYS } from '../types/access.js';
import type {
  MenuItemNode,
  MenuLocation,
  ResolvedMenu,
} from '../types/menu.js';
import type {
  FormFieldDefinition,
  FormSubmitResult,
  FullBackupSnapshot,
  GlobalSearchHit,
  PublicFormDefinition,
  ResolvedRedirect,
  RestoreBackupResult,
  SyncMenuResult,
  SystemDiagnosticsSummary,
} from '../types/form.js';
import type {
  AdminAppearanceState,
  AdminThemeCustomization,
  ResolvedAdminConfig,
  ResolvedConfig,
  ResolvedLocalizationConfig,
  RVCMSConfig,
} from '../types/config.js';
import type {
  FieldDefinition,
  MediaField,
  RelationField,
} from '../types/fields.js';
import type { CollectionHookFn, GlobalHookFn } from '../types/hooks.js';
import type { RVCMSPluginSummary } from '../types/plugin.js';
import type { FindQuery, PaginatedResult, WhereClause } from '../types/query.js';
import type {
  BaseDocument,
  CollectionAdminConfig,
  CollectionConfig,
  GlobalAdminConfig,
  GlobalConfig,
} from '../types/schema.js';
import type {
  ResolvedSiteTheme,
  SiteThemeCustomization,
  SiteThemePresetExport,
  SiteThemeState,
  SiteThemeSummary,
} from '../types/site-theme.js';
import {
  resolveSiteTheme,
  sanitizeSiteThemeCustomization,
} from '../themes/define-theme.js';
import { slugify } from '../utils/slugify.js';
import {
  buildCollectionSchema,
  buildGlobalSchema,
  validateWithSchema,
} from '../validation/zod-generator.js';

interface CompiledCollectionSchemas {
  create: z.ZodObject<Record<string, z.ZodType>>;
  update: z.ZodObject<Record<string, z.ZodType>>;
}

export const ADMIN_SETTINGS_GLOBAL_KEY = '__rvcms_admin_settings';
export const SITE_THEME_GLOBAL_KEY = '__rvcms_site_theme';

const AUDIT_SKIP_COLLECTIONS = new Set([
  'sessions',
  'password_resets',
  'audit_logs',
  'revisions',
  'webhooks',
  'form_submissions',
  'document_comments',
  'analytics_events',
]);

const WEBHOOK_SKIP_COLLECTIONS = new Set([
  'sessions',
  'password_resets',
  'audit_logs',
  'revisions',
  'webhooks',
  'roles',
  'menus',
  'forms',
  'form_submissions',
  'redirects',
  'content_types',
  'document_comments',
  'analytics_events',
]);

const SYSTEM_MENU_PERMISSION_MAP: Record<string, SystemPermissionKey> = {
  '/media': 'media',
  '/users': 'users',
  '/roles': 'roles',
  '/menus': 'menus',
  '/themes': 'theme',
  '/activity': 'activity',
  '/api-keys': 'api_keys',
  '/api-docs': 'api_keys',
  '/webhooks': 'webhooks',
  '/email': 'email',
  '/forms': 'forms',
  '/redirects': 'redirects',
  '/content-types': 'content_types',
  '/system': 'system',
};

const DYNAMIC_SLUG_REGEX = /^[a-z][a-z0-9_-]*$/;
const DYNAMIC_FIELD_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const RESERVED_FIELD_NAMES = new Set([
  'id',
  'status',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'scheduledPublishAt',
]);
const RESERVED_ROOT_SLUGS = new Set([
  'admin',
  'api',
  'posts',
  'p',
  '_next',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
]);
const ALLOWED_DYNAMIC_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'richtext',
  'number',
  'boolean',
  'date',
  'select',
  'slug',
  'media',
  'relation',
  'json',
  'array',
  'blocks',
]);

export function normalizeRedirectPath(raw: string): string {
  const withoutHash = raw.split('#')[0] ?? '';
  const withoutQuery = withoutHash.split('?')[0] ?? '';
  let trimmed = withoutQuery.trim();
  if (!trimmed) return '/';
  if (!trimmed.startsWith('/')) trimmed = `/${trimmed}`;
  trimmed = trimmed.replace(/\/{2,}/g, '/');
  if (trimmed.length > 1 && trimmed.endsWith('/')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed;
}

function escapeHtmlBasic(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function collectMenuNodeKeys(
  items: MenuItemNode[],
  set: Set<string>,
): void {
  for (const item of items) {
    if (item.type !== 'group' && item.target) {
      set.add(`${item.type}:${item.target}`);
    }
    if (Array.isArray(item.children) && item.children.length > 0) {
      collectMenuNodeKeys(item.children, set);
    }
  }
}

export type DynamicWebhookEvent =
  | 'create'
  | 'update'
  | 'publish'
  | 'delete'
  | 'restore'
  | 'global_update';

export interface PublishScheduledResult {
  published: Array<{ collection: string; id: string }>;
}

export interface ImportDocumentError {
  index: number;
  message: string;
  issues?: Array<{ path: string; message: string; code?: string }>;
}

export interface ImportDocumentsOptions {
  req?: RequestContext;
  mode?: 'create' | 'upsert';
}

export interface ImportDocumentsResult {
  created: number;
  updated: number;
  failed: number;
  errors: ImportDocumentError[];
}

export interface AuditLogInput {
  action: string;
  resource: string;
  resourceId?: string;
  req?: RequestContext;
  actorId?: string;
  actorEmail?: string;
  actorRole?: string;
  details?: Record<string, unknown>;
}

export interface OperationOptions {
  req?: RequestContext;
  populate?: string[] | boolean;
  includeDeleted?: boolean;
  force?: boolean;
  locale?: string;
}

export interface CollectionPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export interface GlobalPermissions {
  read: boolean;
  update: boolean;
}

export interface UserPermissionsMap {
  collections: Record<string, CollectionPermissions>;
  globals: Record<string, GlobalPermissions>;
  system: Record<SystemPermissionKey, boolean>;
}

export interface SchemaCollectionSummary {
  slug: string;
  label?: string;
  pluralLabel?: string;
  description?: string;
  fields: FieldDefinition[];
  drafts: boolean;
  timestamps: boolean;
  softDelete: boolean;
  versions: boolean;
  system: boolean;
  dynamic?: boolean;
  admin?: CollectionAdminConfig;
}

export interface SchemaGlobalSummary {
  slug: string;
  label?: string;
  description?: string;
  fields: FieldDefinition[];
  admin?: GlobalAdminConfig;
}

export interface SchemaSummary {
  collections: SchemaCollectionSummary[];
  globals: SchemaGlobalSummary[];
  admin: ResolvedAdminConfig;
  localization: ResolvedLocalizationConfig | null;
  db: {
    name: string;
    dialect: string;
  };
  storage: {
    name: string;
    provider: string;
    supportsPresignedUpload: boolean;
  } | null;
  email: {
    name: string;
    provider: string;
  } | null;
  plugins: RVCMSPluginSummary[];
  siteThemes: SiteThemeSummary[];
}

const DEFAULT_REQ_CONTEXT: RequestContext = {
  user: null,
};

function deny(req: RequestContext, message: string): never {
  if (!req.user) {
    throw new UnauthorizedError(message);
  }
  throw new ForbiddenError(message);
}

function isLocaleMap(
  value: unknown,
  localeSet: Set<string>,
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length === 0) return false;
  return keys.every((k) => localeSet.has(k));
}

function resolveLocalizedRead(
  fields: FieldDefinition[],
  doc: Record<string, unknown>,
  localization: ResolvedLocalizationConfig | undefined,
  requestedLocale?: string,
): Record<string, unknown> {
  if (!localization) return doc;
  const localizedFields = fields.filter((f) => f.localized);
  if (localizedFields.length === 0) return doc;

  const localeSet = new Set(localization.locales.map((l) => l.code));
  const targetLocale =
    requestedLocale && requestedLocale !== 'all'
      ? localeSet.has(requestedLocale)
        ? requestedLocale
        : localization.defaultLocale
      : localization.defaultLocale;
  const allLocales = requestedLocale === 'all';

  let next = doc;
  for (const f of localizedFields) {
    const raw = doc[f.name];
    if (raw === undefined || raw === null) continue;

    if (allLocales) {
      if (!isLocaleMap(raw, localeSet)) {
        if (next === doc) next = { ...doc };
        next[f.name] = { [localization.defaultLocale]: raw };
      }
      continue;
    }

    if (isLocaleMap(raw, localeSet)) {
      let resolved = raw[targetLocale];
      if (
        (resolved === undefined || resolved === null || resolved === '') &&
        localization.fallback &&
        targetLocale !== localization.defaultLocale
      ) {
        resolved = raw[localization.defaultLocale];
      }
      if (next === doc) next = { ...doc };
      next[f.name] = resolved ?? null;
    } else if (
      targetLocale !== localization.defaultLocale &&
      !localization.fallback
    ) {
      if (next === doc) next = { ...doc };
      next[f.name] = null;
    }
  }
  return next;
}

function prepareLocalizedWrite(
  fields: FieldDefinition[],
  input: Record<string, unknown>,
  existingDoc: Record<string, unknown> | undefined,
  localization: ResolvedLocalizationConfig | undefined,
  targetLocale?: string,
): Record<string, unknown> {
  if (!localization) return input;
  const localizedFields = fields.filter((f) => f.localized);
  if (localizedFields.length === 0) return input;

  const localeSet = new Set(localization.locales.map((l) => l.code));
  const writeLocale =
    targetLocale && targetLocale !== 'all' && localeSet.has(targetLocale)
      ? targetLocale
      : localization.defaultLocale;

  let next = input;
  for (const f of localizedFields) {
    if (!(f.name in input)) continue;
    const incoming = input[f.name];
    if (incoming === undefined) continue;

    const existingVal = existingDoc?.[f.name];
    const baseMap: Record<string, unknown> =
      existingVal !== undefined && existingVal !== null
        ? isLocaleMap(existingVal, localeSet)
          ? { ...existingVal }
          : { [localization.defaultLocale]: existingVal }
        : {};

    if (incoming === null) {
      if (targetLocale === 'all') {
        if (next === input) next = { ...input };
        next[f.name] = null;
      } else {
        baseMap[writeLocale] = null;
        if (next === input) next = { ...input };
        next[f.name] = baseMap;
      }
      continue;
    }

    if (isLocaleMap(incoming, localeSet)) {
      if (next === input) next = { ...input };
      next[f.name] = { ...baseMap, ...incoming };
    } else {
      baseMap[writeLocale] = incoming;
      if (next === input) next = { ...input };
      next[f.name] = baseMap;
    }
  }
  return next;
}

function buildSoftDeleteWhere(
  collection: CollectionConfig,
  opts: { includeDeleted?: boolean; onlyDeleted?: boolean },
): WhereClause | undefined {
  if (!collection.softDelete) return undefined;
  if (opts.onlyDeleted) {
    return { deletedAt: { exists: true } };
  }
  if (opts.includeDeleted) {
    return undefined;
  }
  return { deletedAt: { exists: false } };
}

async function resolveAccess(
  accessFn: AccessFn | undefined,
  req: RequestContext,
  extra?: { id?: string; data?: Record<string, unknown> },
): Promise<WhereClause | undefined> {
  if (req.overrideAccess) {
    return undefined;
  }

  if (!accessFn) {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    return undefined;
  }

  const result = await accessFn({ req, id: extra?.id, data: extra?.data });
  if (result === true) {
    return undefined;
  }
  if (result === false) {
    deny(req, 'Access denied');
  }
  return result;
}

async function runCollectionDataHooks(
  hooks:
    | Array<CollectionHookFn<Record<string, unknown>, Record<string, unknown> | void>>
    | undefined,
  initialData: Record<string, unknown>,
  context: {
    originalDoc?: Record<string, unknown>;
    id?: string;
    operation: 'create' | 'update' | 'delete' | 'read';
    req: RequestContext;
    collection: string;
  },
): Promise<Record<string, unknown>> {
  let data = initialData;
  if (!hooks) return data;

  for (const hook of hooks) {
    const next = await hook({ ...context, data });
    if (next !== undefined) {
      data = next;
    }
  }
  return data;
}

async function runCollectionVoidHooks(
  hooks: Array<CollectionHookFn<Record<string, unknown>, void>> | undefined,
  data: Record<string, unknown>,
  context: {
    originalDoc?: Record<string, unknown>;
    id?: string;
    operation: 'create' | 'update' | 'delete' | 'read';
    req: RequestContext;
    collection: string;
  },
): Promise<void> {
  if (!hooks) return;
  for (const hook of hooks) {
    await hook({ ...context, data });
  }
}

async function runGlobalDataHooks(
  hooks:
    | Array<GlobalHookFn<Record<string, unknown>, Record<string, unknown> | void>>
    | undefined,
  initialData: Record<string, unknown>,
  context: {
    originalDoc?: Record<string, unknown>;
    operation: 'read' | 'update';
    req: RequestContext;
    global: string;
  },
): Promise<Record<string, unknown>> {
  let data = initialData;
  if (!hooks) return data;

  for (const hook of hooks) {
    const next = await hook({ ...context, data });
    if (next !== undefined) {
      data = next;
    }
  }
  return data;
}

export class RVCMS {
  public readonly config: ResolvedConfig;
  public readonly db: DatabaseAdapter;
  public readonly auth: AuthService;
  public readonly media: MediaService;
  public readonly email: EmailService;

  private readonly collectionSchemas = new Map<
    string,
    CompiledCollectionSchemas
  >();
  private readonly globalSchemas = new Map<
    string,
    z.ZodObject<Record<string, z.ZodType>>
  >();
  private readonly staticCollectionSlugs: Set<string>;
  private readonly dynamicCollectionSlugs = new Set<string>();

  constructor(rawConfig: RVCMSConfig) {
    this.config = resolveConfig(rawConfig);
    this.db = this.config.db;
    this.auth = new AuthService(this);
    this.media = new MediaService(this);
    this.email = new EmailService(this);
    this.staticCollectionSlugs = new Set(
      this.config.collections.map((c) => c.slug),
    );

    for (const col of this.config.collections) {
      this.collectionSchemas.set(col.slug, {
        create: buildCollectionSchema(col, 'create', this.config.localization),
        update: buildCollectionSchema(col, 'update', this.config.localization),
      });
    }

    for (const g of this.config.globals) {
      this.globalSchemas.set(
        g.slug,
        buildGlobalSchema(g, this.config.localization),
      );
    }
  }

  getPluginSummaries(): RVCMSPluginSummary[] {
    return this.config.plugins.map((plugin) => ({
      name: plugin.name,
      version: plugin.version,
      description: plugin.description,
      routes: (plugin.routes ?? []).map((route) => ({
        method: route.method,
        path: normalizePluginRoutePath(route.path),
        summary: route.summary,
        requireAuth: route.requireAuth,
        requireAdmin: route.requireAdmin,
      })),
    }));
  }

  getSchemaSummary(): SchemaSummary {
    return {
      collections: this.config.collections.map((c) => ({
        slug: c.slug,
        label: c.label,
        pluralLabel: c.pluralLabel,
        description: c.description,
        fields: c.fields,
        drafts: c.drafts !== false,
        timestamps: c.timestamps !== false,
        softDelete: Boolean(c.softDelete),
        versions: Boolean(c.versions),
        system: Boolean(c.system),
        dynamic: this.dynamicCollectionSlugs.has(c.slug),
        admin: c.admin,
      })),
      globals: this.config.globals.map((g) => ({
        slug: g.slug,
        label: g.label,
        description: g.description,
        fields: g.fields,
        admin: g.admin,
      })),
      admin: this.config.admin,
      localization: this.config.localization ?? null,
      db: {
        name: this.db.name,
        dialect: this.db.dialect,
      },
      storage: this.config.storage
        ? {
            name: this.config.storage.name,
            provider: this.config.storage.provider,
            supportsPresignedUpload: this.config.storage.supportsPresignedUpload,
          }
        : null,
      email: this.config.email
        ? {
            name: this.config.email.name,
            provider: this.config.email.provider,
          }
        : null,
      plugins: this.getPluginSummaries(),
      siteThemes: this.listSiteThemes(),
    };
  }

  get storage(): StorageAdapter {
    if (!this.config.storage) {
      throw new ConfigError('No storage adapter configured.');
    }
    return this.config.storage;
  }

  async init(): Promise<void> {
    await this.db.init(this.config);
    await this.db.connect();
    await this.db.syncSchema(this.config);
    await this.loadDynamicContentTypes();
    for (const plugin of this.config.plugins) {
      if (plugin.onInit) {
        await plugin.onInit(this);
      }
    }
  }

  async close(): Promise<void> {
    for (let i = this.config.plugins.length - 1; i >= 0; i--) {
      const plugin = this.config.plugins[i]!;
      if (plugin.onClose) {
        await plugin.onClose(this);
      }
    }
    await this.config.email?.close?.();
    await this.db.disconnect();
  }

  async getActiveTheme(): Promise<string> {
    const appearance = await this.getAdminAppearance();
    return appearance.activeTheme;
  }

  private sanitizeAdminCustomization(
    raw: unknown,
    strict = false,
  ): AdminThemeCustomization {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const obj = raw as Record<string, unknown>;
    const result: AdminThemeCustomization = {};
    const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

    const readHex = (key: 'primaryColor' | 'siderBg' | 'headerBg') => {
      if (!(key in obj)) return;
      const val = obj[key];
      if (val === null || val === '') {
        if (strict) result[key] = null;
        return;
      }
      if (typeof val === 'string' && HEX_RE.test(val.trim())) {
        result[key] = val.trim();
        return;
      }
      if (strict) {
        throw new ValidationError([
          {
            path: `customization.${key}`,
            message: `${key} must be a valid hex color (e.g. #0f766e).`,
          },
        ]);
      }
    };

    readHex('primaryColor');
    readHex('siderBg');
    readHex('headerBg');

    if ('borderRadius' in obj) {
      const val = obj.borderRadius;
      if (val === null || val === '') {
        if (strict) result.borderRadius = null;
      } else if (
        typeof val === 'number' &&
        Number.isInteger(val) &&
        val >= 0 &&
        val <= 20
      ) {
        result.borderRadius = val;
      } else if (strict) {
        throw new ValidationError([
          {
            path: 'customization.borderRadius',
            message: 'borderRadius must be an integer between 0 and 20.',
          },
        ]);
      }
    }

    if ('brandTitle' in obj) {
      const val = obj.brandTitle;
      if (val === null || (typeof val === 'string' && !val.trim())) {
        if (strict) result.brandTitle = null;
      } else if (typeof val === 'string') {
        result.brandTitle = val.trim().slice(0, 80);
      } else if (strict) {
        throw new ValidationError([
          {
            path: 'customization.brandTitle',
            message: 'brandTitle must be a string.',
          },
        ]);
      }
    }

    if ('brandLogo' in obj) {
      const val = obj.brandLogo;
      if (val === null || (typeof val === 'string' && !val.trim())) {
        if (strict) result.brandLogo = null;
      } else if (typeof val === 'string') {
        const trimmed = val.trim();
        const isSafe =
          (trimmed.startsWith('/') &&
            !trimmed.startsWith('//') &&
            !trimmed.startsWith('/\\') &&
            !trimmed.includes('\\')) ||
          trimmed.startsWith('https://') ||
          trimmed.startsWith('http://');
        if (isSafe) {
          result.brandLogo = trimmed;
        } else if (strict) {
          throw new ValidationError([
            {
              path: 'customization.brandLogo',
              message:
                'brandLogo must be a relative path starting with "/" or an http(s) URL.',
            },
          ]);
        }
      } else if (strict) {
        throw new ValidationError([
          {
            path: 'customization.brandLogo',
            message: 'brandLogo must be a string.',
          },
        ]);
      }
    }

    return result;
  }

  async getAdminAppearance(): Promise<AdminAppearanceState> {
    const stored = await this.db.getGlobal<{
      activeTheme?: unknown;
      customization?: unknown;
    }>(ADMIN_SETTINGS_GLOBAL_KEY);
    const candidate =
      typeof stored?.activeTheme === 'string' ? stored.activeTheme : undefined;
    const activeTheme =
      candidate && this.config.admin.theme.presets[candidate]
        ? candidate
        : this.config.admin.theme.defaultTheme;
    const customization = this.sanitizeAdminCustomization(
      stored?.customization,
      false,
    );
    return { activeTheme, customization };
  }

  private getMaxRevisions(collection: CollectionConfig): number | null {
    if (!collection.versions) return null;
    if (collection.versions === true) return 25;
    return collection.versions.maxPerDoc ?? 25;
  }

  private buildRevisionSnapshot(
    collection: CollectionConfig,
    doc: Record<string, unknown>,
  ): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {};
    for (const f of collection.fields) {
      if (f.hidden) continue;
      if (doc[f.name] !== undefined) {
        snapshot[f.name] = doc[f.name];
      }
    }
    if (collection.drafts !== false && doc.status !== undefined) {
      snapshot.status = doc.status;
    }
    return snapshot;
  }

  private async saveRevision(
    collection: CollectionConfig,
    doc: BaseDocument,
    reason: 'create' | 'update' | 'publish' | 'restore',
    req: RequestContext,
  ): Promise<void> {
    const maxPerDoc = this.getMaxRevisions(collection);
    if (maxPerDoc === null) return;
    try {
      const latest = await this.db.find(
        'revisions',
        normalizeFindQuery({
          where: {
            and: [
              { collection: { equals: collection.slug } },
              { documentId: { equals: doc.id } },
            ],
          },
          sort: '-version',
          page: 1,
          limit: 1,
        }),
      );
      const nextVersion = Number(latest.docs[0]?.version ?? 0) + 1;
      const now = new Date().toISOString();
      await this.db.create('revisions', {
        collection: collection.slug,
        documentId: doc.id,
        version: nextVersion,
        status: doc.status ?? null,
        reason,
        actorId: req.user?.id ?? null,
        actorEmail: req.user?.email ?? null,
        snapshot: this.buildRevisionSnapshot(collection, doc),
        createdAt: now,
        updatedAt: now,
      });

      if (maxPerDoc > 0 && nextVersion > maxPerDoc) {
        const allRevs = await this.db.find(
          'revisions',
          normalizeFindQuery({
            where: {
              and: [
                { collection: { equals: collection.slug } },
                { documentId: { equals: doc.id } },
              ],
            },
            sort: '-version',
            page: 1,
            limit: 100,
          }),
        );
        for (let i = maxPerDoc; i < allRevs.docs.length; i++) {
          const old = allRevs.docs[i];
          if (old) {
            await this.db.delete('revisions', old.id);
          }
        }
      }
    } catch {
      // Revision snapshotting is best-effort and must not break primary writes.
    }
  }

  async listRevisions(
    collectionSlug: string,
    docId: string,
    query: { page?: number; limit?: number } = {},
    options: OperationOptions = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const collection = this.getCollection(collectionSlug);
    if (!collection.versions) {
      throw new ValidationError([
        {
          path: 'collection',
          message: `Collection "${collectionSlug}" does not have versions enabled.`,
        },
      ]);
    }
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'read',
      req,
      { id: docId },
    );
    const doc = await this.db.findById(collectionSlug, docId);
    if (!doc) {
      throw new NotFoundError(
        `Document "${docId}" in collection "${collectionSlug}" not found.`,
      );
    }
    if (accessWhere && !matchesWhere(doc, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    return this.db.find(
      'revisions',
      normalizeFindQuery({
        where: {
          and: [
            { collection: { equals: collectionSlug } },
            { documentId: { equals: docId } },
          ],
        },
        sort: '-version',
        page: query.page ?? 1,
        limit: query.limit ?? 25,
      }),
    );
  }

  async restoreRevision<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    docId: string,
    revisionId: string,
    options: OperationOptions = {},
  ): Promise<T> {
    const collection = this.getCollection(collectionSlug);
    if (!collection.versions) {
      throw new ValidationError([
        {
          path: 'collection',
          message: `Collection "${collectionSlug}" does not have versions enabled.`,
        },
      ]);
    }

    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'update',
      req,
      { id: docId },
    );

    const existing = await this.db.findById<T>(collectionSlug, docId);
    if (
      !existing ||
      (collection.softDelete &&
        existing.deletedAt !== undefined &&
        existing.deletedAt !== null)
    ) {
      throw new NotFoundError(
        `Document "${docId}" in collection "${collectionSlug}" not found.`,
      );
    }
    if (accessWhere && !matchesWhere(existing, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    const rev = await this.db.findById('revisions', revisionId);
    if (
      !rev ||
      rev.collection !== collectionSlug ||
      rev.documentId !== docId ||
      !rev.snapshot ||
      typeof rev.snapshot !== 'object'
    ) {
      throw new NotFoundError(
        `Revision "${revisionId}" for document "${docId}" not found.`,
      );
    }

    const snapshot = rev.snapshot as Record<string, unknown>;
    const payload: Record<string, unknown> = {};
    for (const f of collection.fields) {
      if (f.hidden || f.readOnly) continue;
      if (f.name in snapshot) {
        payload[f.name] = snapshot[f.name];
      }
    }
    if (collection.drafts !== false && typeof snapshot.status === 'string') {
      payload.status = snapshot.status;
    }

    const schemas = this.collectionSchemas.get(collectionSlug)!;
    let validated = validateWithSchema(schemas.update, payload) as Record<
      string,
      unknown
    >;
    if (collection.timestamps !== false) {
      validated.updatedAt = new Date().toISOString();
    }

    validated = await runCollectionDataHooks(
      collection.hooks?.beforeChange,
      validated,
      {
        id: docId,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    const updated = await this.db.update<T>(collectionSlug, docId, validated);
    if (!updated) {
      throw new NotFoundError(
        `Document "${docId}" in collection "${collectionSlug}" not found.`,
      );
    }

    const afterChangeDoc = await runCollectionDataHooks(
      collection.hooks?.afterChange,
      updated,
      {
        id: docId,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    const afterReadDoc = await runCollectionDataHooks(
      collection.hooks?.afterRead,
      afterChangeDoc,
      {
        id: docId,
        originalDoc: existing,
        operation: 'read',
        req,
        collection: collectionSlug,
      },
    );

    await this.saveRevision(collection, updated, 'restore', req);

    if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.recordAudit({
        action: 'restore_revision',
        resource: collectionSlug,
        resourceId: docId,
        req,
        details: { revisionId, version: rev.version },
      });
    }

    return afterReadDoc as T;
  }

  async duplicate<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    id: string,
    options: OperationOptions = {},
  ): Promise<T> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveCollectionAccess(collection, 'read', req, { id });
    await this.resolveCollectionAccess(collection, 'create', req);

    const existing = await this.findById<T>(collectionSlug, id, { req });
    if (!existing) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    const payload: Record<string, unknown> = {};
    for (const f of collection.fields) {
      if (f.hidden || f.readOnly) continue;
      if (existing[f.name] !== undefined && existing[f.name] !== null) {
        payload[f.name] = existing[f.name];
      }
    }

    if (collection.drafts !== false) {
      payload.status = 'draft';
    }

    const titleKey = collection.admin?.useAsTitle ?? 'title';
    const titleField = collection.fields.find(
      (f) => f.name === titleKey && f.type === 'text',
    ) ??
      collection.fields.find(
        (f) => (f.name === 'title' || f.name === 'name') && f.type === 'text',
      );
    if (titleField && typeof payload[titleField.name] === 'string') {
      payload[titleField.name] = `${String(payload[titleField.name])} (Copy)`;
    }

    for (const f of collection.fields) {
      if (f.unique && (f.type === 'slug' || f.type === 'text')) {
        const current = payload[f.name];
        if (typeof current === 'string' && current.length > 0) {
          const baseCandidate = `${current}-copy`;
          const hit = await this.db.findOne(collectionSlug, {
            [f.name]: { equals: baseCandidate },
          });
          if (!hit) {
            payload[f.name] = baseCandidate;
          } else {
            const suffix = Math.random().toString(36).slice(2, 6);
            payload[f.name] = `${baseCandidate}-${suffix}`;
          }
        }
      }
    }

    return this.create<T>(collectionSlug, payload, { req });
  }

  async importDocuments(
    collectionSlug: string,
    records: Record<string, unknown>[],
    options: ImportDocumentsOptions = {},
  ): Promise<ImportDocumentsResult> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveCollectionAccess(collection, 'create', req);

    const mode = options.mode ?? 'create';
    const uniqueFields = collection.fields.filter((f) => f.unique);
    let created = 0;
    let updated = 0;
    const errors: ImportDocumentError[] = [];

    for (let index = 0; index < records.length; index++) {
      const raw = records[index];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push({ index, message: 'Record must be a JSON object.' });
        continue;
      }

      const payload: Record<string, unknown> = { ...raw };
      const rawId = typeof payload.id === 'string' && payload.id ? payload.id : undefined;
      delete payload.id;
      delete payload.createdAt;
      delete payload.updatedAt;
      delete payload.deletedAt;

      try {
        if (mode === 'upsert') {
          let existing: BaseDocument | null = null;
          if (rawId) {
            existing = await this.db.findById(collectionSlug, rawId);
          }
          if (!existing) {
            for (const uf of uniqueFields) {
              const val = payload[uf.name];
              if (val !== undefined && val !== null && val !== '') {
                existing = await this.db.findOne(collectionSlug, {
                  [uf.name]: { equals: val },
                });
                if (existing) break;
              }
            }
          }
          if (existing) {
            await this.update(collectionSlug, existing.id, payload, { req });
            updated++;
            continue;
          }
        }

        await this.create(collectionSlug, payload, { req });
        created++;
      } catch (err) {
        errors.push({
          index,
          message: err instanceof Error ? err.message : 'Failed to import row.',
          ...(err instanceof ValidationError ? { issues: err.issues } : {}),
        });
      }
    }

    if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.recordAudit({
        action: 'import',
        resource: collectionSlug,
        req,
        details: { created, updated, failed: errors.length, mode },
      });
    }

    return {
      created,
      updated,
      failed: errors.length,
      errors,
    };
  }

  async recordAudit(entry: AuditLogInput): Promise<void> {
    if (!this.config.auditLog) return;
    try {
      const now = new Date().toISOString();
      await this.db.create('audit_logs', {
        action: entry.action,
        resource: entry.resource,
        resourceId: entry.resourceId ?? null,
        actorId: entry.actorId ?? entry.req?.user?.id ?? null,
        actorEmail: entry.actorEmail ?? entry.req?.user?.email ?? null,
        actorRole: entry.actorRole ?? entry.req?.user?.role ?? null,
        details: entry.details ?? null,
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      // Audit logging is best-effort and must never break primary mutations.
    }
  }

  async setActiveTheme(
    themeKey: string,
    req?: RequestContext,
  ): Promise<string> {
    const state = await this.updateAdminAppearance({ theme: themeKey }, req);
    return state.activeTheme;
  }

  async updateAdminAppearance(
    input: {
      theme?: string;
      customization?: AdminThemeCustomization;
      resetCustomization?: boolean;
    },
    req?: RequestContext,
  ): Promise<AdminAppearanceState> {
    const existing = await this.getAdminAppearance();
    let nextTheme = existing.activeTheme;

    if (input.theme !== undefined) {
      if (!input.theme || !this.config.admin.theme.presets[input.theme]) {
        throw new ValidationError([
          {
            path: 'theme',
            message: `Theme preset "${input.theme}" does not exist.`,
          },
        ]);
      }
      nextTheme = input.theme;
    }

    let nextCustomization: AdminThemeCustomization = existing.customization;
    if (input.resetCustomization === true) {
      nextCustomization = {};
    } else if (input.customization !== undefined) {
      const validated = this.sanitizeAdminCustomization(
        input.customization,
        true,
      );
      const merged: AdminThemeCustomization = {
        ...existing.customization,
        ...validated,
      };
      for (const k of Object.keys(merged) as Array<keyof AdminThemeCustomization>) {
        if (merged[k] === null || merged[k] === undefined) {
          delete merged[k];
        }
      }
      nextCustomization = merged;
    }

    await this.db.updateGlobal(ADMIN_SETTINGS_GLOBAL_KEY, {
      activeTheme: nextTheme,
      customization: nextCustomization,
    });

    if (req) {
      await this.recordAudit({
        action: 'theme_change',
        resource: 'theme',
        req,
        details: {
          theme: nextTheme,
          resetCustomization: Boolean(input.resetCustomization),
          customization: nextCustomization,
        },
      });
    }

    return {
      activeTheme: nextTheme,
      customization: nextCustomization,
    };
  }

  listSiteThemes(): SiteThemeSummary[] {
    return this.config.siteThemes;
  }

  async getSiteThemeState(): Promise<SiteThemeState> {
    const stored = await this.db.getGlobal<{
      activeThemeId?: unknown;
      customizationsByTheme?: unknown;
    }>(SITE_THEME_GLOBAL_KEY);
    const candidate =
      typeof stored?.activeThemeId === 'string'
        ? stored.activeThemeId
        : undefined;
    const activeThemeId =
      candidate && this.config.siteThemeMap.has(candidate)
        ? candidate
        : this.config.defaultSiteTheme;

    const customizationsByTheme: Record<string, SiteThemeCustomization> = {};
    if (
      stored?.customizationsByTheme &&
      typeof stored.customizationsByTheme === 'object' &&
      !Array.isArray(stored.customizationsByTheme)
    ) {
      const rawMap = stored.customizationsByTheme as Record<string, unknown>;
      for (const themeId of Object.keys(rawMap)) {
        if (
          themeId === '__proto__' ||
          themeId === 'constructor' ||
          themeId === 'prototype'
        ) {
          continue;
        }
        const themeDef = this.config.siteThemeMap.get(themeId);
        if (!themeDef) continue;
        const clean = sanitizeSiteThemeCustomization(
          rawMap[themeId],
          themeDef,
          false,
        );
        if (Object.keys(clean).length > 0) {
          customizationsByTheme[themeId] = clean;
        }
      }
    }

    return { activeThemeId, customizationsByTheme };
  }

  async getResolvedSiteTheme(
    overrideThemeId?: string,
    options?: { isPreview?: boolean; draftCustomization?: unknown },
  ): Promise<ResolvedSiteTheme> {
    const state = await this.getSiteThemeState();
    const validOverride =
      overrideThemeId && this.config.siteThemeMap.has(overrideThemeId)
        ? overrideThemeId
        : undefined;
    const targetId = validOverride ?? state.activeThemeId;
    const themeDef =
      this.config.siteThemeMap.get(targetId) ??
      this.config.siteThemeMap.get(this.config.defaultSiteTheme) ??
      this.config.siteThemes[0]!;

    let effectiveCustomization: SiteThemeCustomization =
      state.customizationsByTheme[themeDef.id] ?? {};
    const allowDraft = options?.draftCustomization !== undefined && options.isPreview !== false;
    if (allowDraft) {
      const draftClean = sanitizeSiteThemeCustomization(
        options.draftCustomization,
        themeDef,
        false,
      );
      const merged: SiteThemeCustomization = {
        ...effectiveCustomization,
        ...draftClean,
      };
      if (effectiveCustomization.customSettings || draftClean.customSettings) {
        merged.customSettings = {
          ...(effectiveCustomization.customSettings ?? {}),
          ...(draftClean.customSettings ?? {}),
        };
      }
      for (const key of Object.keys(merged) as Array<keyof SiteThemeCustomization>) {
        if (merged[key] === null || merged[key] === undefined) {
          delete merged[key];
        }
      }
      effectiveCustomization = merged;
    }

    return resolveSiteTheme(
      themeDef,
      effectiveCustomization,
      validOverride ? (options?.isPreview ?? true) : false,
    );
  }

  async updateSiteTheme(
    input: {
      activeThemeId?: string;
      themeId?: string;
      customization?: SiteThemeCustomization;
      resetCustomization?: boolean;
      resetAll?: boolean;
    },
    req?: RequestContext,
  ): Promise<SiteThemeState> {
    const existing = await this.getSiteThemeState();
    let nextActiveThemeId = existing.activeThemeId;
    const nextCustomizations: Record<string, SiteThemeCustomization> = {
      ...existing.customizationsByTheme,
    };

    if (input.activeThemeId !== undefined) {
      if (
        !input.activeThemeId ||
        !this.config.siteThemeMap.has(input.activeThemeId)
      ) {
        throw new ValidationError([
          {
            path: 'activeThemeId',
            message: `Site theme "${input.activeThemeId}" does not exist.`,
          },
        ]);
      }
      nextActiveThemeId = input.activeThemeId;
    }

    const targetThemeId = input.themeId ?? nextActiveThemeId;
    const targetTheme = this.config.siteThemeMap.get(targetThemeId);
    if (!targetTheme) {
      throw new ValidationError([
        {
          path: 'themeId',
          message: `Site theme "${targetThemeId}" does not exist.`,
        },
      ]);
    }

    if (input.resetAll === true) {
      for (const k of Object.keys(nextCustomizations)) {
        delete nextCustomizations[k];
      }
      nextActiveThemeId = input.activeThemeId ?? this.config.defaultSiteTheme;
    } else if (input.resetCustomization === true) {
      delete nextCustomizations[targetThemeId];
    } else if (input.customization !== undefined) {
      const validated = sanitizeSiteThemeCustomization(
        input.customization,
        targetTheme,
        true,
      );
      const prev = nextCustomizations[targetThemeId] ?? {};
      const merged: SiteThemeCustomization = { ...prev, ...validated };

      if (prev.customSettings || validated.customSettings) {
        merged.customSettings = {
          ...(prev.customSettings ?? {}),
          ...(validated.customSettings ?? {}),
        };
      }

      for (const key of Object.keys(merged) as Array<keyof SiteThemeCustomization>) {
        if (merged[key] === null || merged[key] === undefined) {
          delete merged[key];
        }
      }

      if (Object.keys(merged).length > 0) {
        nextCustomizations[targetThemeId] = merged;
      } else {
        delete nextCustomizations[targetThemeId];
      }
    }

    await this.db.updateGlobal(SITE_THEME_GLOBAL_KEY, {
      activeThemeId: nextActiveThemeId,
      customizationsByTheme: nextCustomizations,
    });

    if (req) {
      await this.recordAudit({
        action: 'site_theme_change',
        resource: 'site_theme',
        req,
        details: {
          activeThemeId: nextActiveThemeId,
          targetThemeId,
          resetCustomization: Boolean(input.resetCustomization),
          resetAll: Boolean(input.resetAll),
        },
      });
    }

    return {
      activeThemeId: nextActiveThemeId,
      customizationsByTheme: nextCustomizations,
    };
  }

  async exportSiteThemePreset(
    themeId?: string,
  ): Promise<SiteThemePresetExport> {
    const state = await this.getSiteThemeState();
    const targetId = themeId ?? state.activeThemeId;
    if (!this.config.siteThemeMap.has(targetId)) {
      throw new ValidationError([
        {
          path: 'themeId',
          message: `Site theme "${targetId}" does not exist.`,
        },
      ]);
    }
    return {
      version: 1,
      themeId: targetId,
      customization: state.customizationsByTheme[targetId] ?? {},
      exportedAt: new Date().toISOString(),
    };
  }

  async importSiteThemePreset(
    raw: unknown,
    req?: RequestContext,
  ): Promise<SiteThemeState> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ValidationError([
        { path: 'preset', message: 'Preset payload must be a JSON object.' },
      ]);
    }
    const obj = raw as Record<string, unknown>;
    const themeId = typeof obj.themeId === 'string' ? obj.themeId.trim() : '';
    const targetTheme = this.config.siteThemeMap.get(themeId);
    if (!targetTheme) {
      throw new ValidationError([
        {
          path: 'themeId',
          message: `Site theme "${themeId}" does not exist.`,
        },
      ]);
    }
    const customization = sanitizeSiteThemeCustomization(
      obj.customization ?? {},
      targetTheme,
      true,
    );
    const activate = obj.activate !== false;
    return this.updateSiteTheme(
      {
        ...(activate ? { activeThemeId: themeId } : {}),
        themeId,
        resetCustomization: true,
      },
      undefined,
    ).then(() =>
      this.updateSiteTheme(
        {
          ...(activate ? { activeThemeId: themeId } : {}),
          themeId,
          customization,
        },
        req,
      ),
    );
  }

  private getCollection(slug: string): CollectionConfig {
    const col = this.config.collectionMap.get(slug);
    if (!col) {
      throw new NotFoundError(`Collection "${slug}" does not exist.`);
    }
    return col;
  }

  private getGlobalConfig(slug: string): GlobalConfig {
    const g = this.config.globalMap.get(slug);
    if (!g) {
      throw new NotFoundError(`Global "${slug}" does not exist.`);
    }
    return g;
  }

  private validateRootPreviewSlugs(
    collection: CollectionConfig,
    data: Record<string, unknown>,
  ): void {
    if (collection.admin?.previewPath !== '/:slug') return;
    const issues: ValidationIssue[] = [];
    for (const f of collection.fields) {
      if (f.type !== 'slug') continue;
      const raw = data[f.name];
      if (typeof raw !== 'string') continue;
      const normalized = raw.trim().toLowerCase();
      if (normalized && RESERVED_ROOT_SLUGS.has(normalized)) {
        issues.push({
          path: f.name,
          message: `Slug "${raw}" is reserved for a system route and cannot be used at "/:slug".`,
        });
      }
    }
    if (issues.length > 0) {
      throw new ValidationError(issues);
    }
  }

  private applyAutoSlugs(
    collection: CollectionConfig,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    let next = data;
    const localeSet = this.config.localization
      ? new Set(this.config.localization.locales.map((l) => l.code))
      : null;
    for (const f of collection.fields) {
      if (f.type === 'slug' && f.from) {
        const current = next[f.name];
        let source = next[f.from];
        if (localeSet && isLocaleMap(source, localeSet)) {
          source =
            source[this.config.localization!.defaultLocale] ??
            Object.values(source).find((v) => typeof v === 'string' && v.trim());
        }
        if (
          (current === undefined || current === null || current === '') &&
          typeof source === 'string' &&
          source.trim().length > 0
        ) {
          if (next === data) {
            next = { ...data };
          }
          next[f.name] = slugify(source);
        }
      }
    }
    return next;
  }

  async getRoleBySlug(slug: string): Promise<BaseDocument | null> {
    if (!slug) return null;
    try {
      return await this.db.findOne('roles', { slug: { equals: slug } });
    } catch {
      return null;
    }
  }

  private extractRolePermissions(
    roleDoc: BaseDocument | null,
  ): RolePermissions | null {
    const perms = roleDoc?.permissions;
    if (!perms || typeof perms !== 'object' || Array.isArray(perms)) {
      return null;
    }
    return perms as RolePermissions;
  }

  async hasSystemPermission(
    req: RequestContext,
    key: SystemPermissionKey,
  ): Promise<boolean> {
    if (req.overrideAccess) return true;
    if (!req.user) return false;
    if (req.user.role === 'admin') return true;

    const perms = this.extractRolePermissions(
      await this.getRoleBySlug(req.user.role),
    );
    if (typeof perms?.system?.[key] === 'boolean') {
      return perms.system[key]!;
    }
    return key === 'media' || key === 'forms' || key === 'redirects'
      ? req.user.role === 'editor'
      : false;
  }

  private async getDynamicCollectionFlag(
    collection: CollectionConfig,
    op: 'read' | 'create' | 'update' | 'delete',
    role: string,
  ): Promise<boolean | undefined> {
    const perms = this.extractRolePermissions(await this.getRoleBySlug(role));
    if (!perms) return undefined;

    if (!collection.system) {
      const flag = perms.collections?.[collection.slug]?.[op];
      return typeof flag === 'boolean' ? flag : undefined;
    }

    switch (collection.slug) {
      case 'media':
        return op === 'read' ? undefined : perms.system?.media;
      case 'users':
        return perms.system?.users;
      case 'roles':
        return op === 'read'
          ? (perms.system?.roles || perms.system?.users || undefined)
          : perms.system?.roles;
      case 'menus':
        return perms.system?.menus;
      case 'forms':
      case 'form_submissions':
        return perms.system?.forms;
      case 'redirects':
        return perms.system?.redirects;
      case 'content_types':
        return perms.system?.content_types;
      case 'audit_logs':
        return op === 'read' ? perms.system?.activity : undefined;
      case 'api_keys':
        return perms.system?.api_keys;
      case 'webhooks':
        return perms.system?.webhooks;
      default:
        return undefined;
    }
  }

  private async resolveCollectionAccess(
    collection: CollectionConfig,
    op: 'read' | 'create' | 'update' | 'delete',
    req: RequestContext,
    extra?: { id?: string; data?: Record<string, unknown> },
  ): Promise<WhereClause | undefined> {
    if (req.overrideAccess) return undefined;

    if (req.user && req.user.role !== 'admin') {
      const dynamicFlag = await this.getDynamicCollectionFlag(
        collection,
        op,
        req.user.role,
      );
      if (dynamicFlag === false) {
        throw new ForbiddenError('Access denied by role permissions');
      }
      if (dynamicFlag === true) {
        const accessFn = collection.access?.[op];
        if (accessFn) {
          const res = await accessFn({ req, id: extra?.id, data: extra?.data });
          if (res && typeof res === 'object') {
            return res;
          }
        }
        return undefined;
      }
    }

    return resolveAccess(collection.access?.[op], req, extra);
  }

  private async resolveGlobalAccess(
    globalConfig: GlobalConfig,
    op: 'read' | 'update',
    req: RequestContext,
    extra?: { data?: Record<string, unknown> },
  ): Promise<void> {
    if (req.overrideAccess) return;

    if (req.user && req.user.role !== 'admin') {
      const perms = this.extractRolePermissions(
        await this.getRoleBySlug(req.user.role),
      );
      const flag = perms?.globals?.[globalConfig.slug]?.[op];
      if (flag === false) {
        throw new ForbiddenError('Access denied by role permissions');
      }
      if (flag === true) {
        return;
      }
    }

    await resolveAccess(globalConfig.access?.[op], req, extra);
  }

  buildDefaultRolePermissions(
    roleSlug: 'admin' | 'editor' | 'viewer',
  ): RolePermissions {
    const collections: RolePermissions['collections'] = {};
    for (const col of this.config.collections) {
      if (col.system) continue;
      if (roleSlug === 'admin') {
        collections[col.slug] = {
          read: true,
          create: true,
          update: true,
          delete: true,
        };
      } else if (roleSlug === 'editor') {
        collections[col.slug] = {
          read: true,
          create: true,
          update: true,
          delete: false,
        };
      } else {
        collections[col.slug] = {
          read: true,
          create: false,
          update: false,
          delete: false,
        };
      }
    }

    const globals: RolePermissions['globals'] = {};
    for (const g of this.config.globals) {
      globals[g.slug] = {
        read: true,
        update: roleSlug === 'admin',
      };
    }

    const system: Partial<Record<SystemPermissionKey, boolean>> = {};
    for (const key of SYSTEM_PERMISSION_KEYS) {
      system[key] =
        roleSlug === 'admin'
          ? true
          : roleSlug === 'editor'
            ? key === 'media' || key === 'forms' || key === 'redirects'
            : false;
    }

    return { collections, globals, system };
  }

  async ensureDefaultRoles(): Promise<BaseDocument[]> {
    const existingCount = await this.db.count('roles');
    if (existingCount === 0) {
      const defaults: Array<{
        slug: 'admin' | 'editor' | 'viewer';
        name: string;
        description: string;
      }> = [
        {
          slug: 'admin',
          name: 'Admin',
          description: 'Full administrative access to content and system settings.',
        },
        {
          slug: 'editor',
          name: 'Editor',
          description: 'Create and edit content collections and media assets.',
        },
        {
          slug: 'viewer',
          name: 'Viewer',
          description: 'Read-only access to published and authorized content.',
        },
      ];
      for (const def of defaults) {
        const now = new Date().toISOString();
        await this.db.create('roles', {
          name: def.name,
          slug: def.slug,
          description: def.description,
          isSystem: true,
          permissions: this.buildDefaultRolePermissions(def.slug),
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const all = await this.db.find(
      'roles',
      normalizeFindQuery({ sort: 'name', limit: 100 }),
    );
    return all.docs;
  }

  async listRoles(
    options: OperationOptions = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.overrideAccess) {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const allowed =
        (await this.hasSystemPermission(req, 'roles')) ||
        (await this.hasSystemPermission(req, 'users')) ||
        (await this.hasSystemPermission(req, 'menus')) ||
        (await this.hasSystemPermission(req, 'api_keys'));
      if (!allowed) {
        throw new ForbiddenError('Permission denied to list roles');
      }
    }
    await this.ensureDefaultRoles();
    return this.db.find(
      'roles',
      normalizeFindQuery({ sort: 'name', limit: 100 }),
    );
  }

  getDefaultAdminMenuItems(): MenuItemNode[] {
    const userCollections = this.config.collections.filter(
      (c) => !c.admin?.hidden && !c.system,
    );
    const visibleGlobals = this.config.globals.filter((g) => !g.admin?.hidden);

    const items: MenuItemNode[] = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        type: 'system',
        target: '/',
        icon: 'dashboard',
        order: 0,
        visibility: 'authenticated',
      },
    ];

    if (userCollections.length > 0) {
      items.push({
        id: 'group-collections',
        label: 'Collections',
        type: 'group',
        order: 10,
        visibility: 'authenticated',
        children: userCollections.map((col, idx) => ({
          id: `col-${col.slug}`,
          label: col.pluralLabel ?? col.label ?? col.slug,
          type: 'collection',
          target: col.slug,
          icon: 'file',
          order: idx,
          visibility: 'authenticated',
        })),
      });
    }

    if (visibleGlobals.length > 0) {
      items.push({
        id: 'group-globals',
        label: 'Globals',
        type: 'group',
        order: 20,
        visibility: 'authenticated',
        children: visibleGlobals.map((g, idx) => ({
          id: `global-${g.slug}`,
          label: g.label ?? g.slug,
          type: 'global',
          target: g.slug,
          icon: 'setting',
          order: idx,
          visibility: 'authenticated',
        })),
      });
    }

    items.push({
      id: 'group-system',
      label: 'System',
      type: 'group',
      order: 30,
      visibility: 'authenticated',
      children: [
        { id: 'sys-media', label: 'Media Library', type: 'system', target: '/media', icon: 'media', order: 0, visibility: 'authenticated' },
        { id: 'sys-users', label: 'Users', type: 'system', target: '/users', icon: 'team', order: 1, visibility: 'authenticated' },
        { id: 'sys-roles', label: 'Roles & Permissions', type: 'system', target: '/roles', icon: 'shield', order: 2, visibility: 'authenticated' },
        { id: 'sys-menus', label: 'Menus', type: 'system', target: '/menus', icon: 'menu', order: 3, visibility: 'authenticated' },
        { id: 'sys-themes', label: 'Themes', type: 'system', target: '/themes', icon: 'skin', order: 4, visibility: 'authenticated' },
        { id: 'sys-activity', label: 'Activity Log', type: 'system', target: '/activity', icon: 'history', order: 5, visibility: 'authenticated' },
        { id: 'sys-api-keys', label: 'API Keys', type: 'system', target: '/api-keys', icon: 'key', order: 5, visibility: 'authenticated' },
        { id: 'sys-webhooks', label: 'Webhooks', type: 'system', target: '/webhooks', icon: 'webhook', order: 6, visibility: 'authenticated' },
        { id: 'sys-email', label: 'Email / SMTP', type: 'system', target: '/email', icon: 'mail', order: 7, visibility: 'authenticated' },
        { id: 'sys-api-docs', label: 'API Explorer', type: 'system', target: '/api-docs', icon: 'api', order: 8, visibility: 'authenticated' },
        { id: 'sys-forms', label: 'Forms', type: 'system', target: '/forms', icon: 'form', order: 9, visibility: 'authenticated' },
        { id: 'sys-redirects', label: 'Redirects', type: 'system', target: '/redirects', icon: 'swap', order: 10, visibility: 'authenticated' },
        { id: 'sys-content-types', label: 'Content Types', type: 'system', target: '/content-types', icon: 'database', order: 11, visibility: 'authenticated' },
        { id: 'sys-system', label: 'System & Backup', type: 'system', target: '/system', icon: 'server', order: 12, visibility: 'authenticated' },
      ],
    });

    return items;
  }

  getDefaultFrontendMenuItems(): MenuItemNode[] {
    const items: MenuItemNode[] = [
      {
        id: 'fe-home',
        label: 'Home',
        type: 'custom',
        target: '/',
        icon: 'globe',
        order: 0,
        visibility: 'public',
      },
    ];
    if (this.config.collectionMap.has('posts')) {
      items.push({
        id: 'fe-posts',
        label: 'Posts',
        type: 'custom',
        target: '/posts',
        icon: 'file',
        order: 1,
        visibility: 'public',
      });
    }
    return items;
  }

  async seedDefaultMenus(
    options: OperationOptions = {},
  ): Promise<{ created: string[] }> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'menus'))) {
      deny(req, 'Permission denied to manage menus');
    }

    const created: string[] = [];
    const now = new Date().toISOString();

    const adminExisting = await this.db.findOne('menus', {
      slug: { equals: 'admin-sidebar' },
    });
    if (!adminExisting) {
      await this.db.create('menus', {
        name: 'Admin Sidebar',
        slug: 'admin-sidebar',
        location: 'admin',
        description: 'Default dynamic sidebar navigation for /admin.',
        active: true,
        items: this.getDefaultAdminMenuItems(),
        createdAt: now,
        updatedAt: now,
      });
      created.push('admin-sidebar');
    }

    const frontendExisting = await this.db.findOne('menus', {
      slug: { equals: 'main-navbar' },
    });
    if (!frontendExisting) {
      await this.db.create('menus', {
        name: 'Main Navbar',
        slug: 'main-navbar',
        location: 'frontend',
        description: 'Public website top navigation menu.',
        active: true,
        items: this.getDefaultFrontendMenuItems(),
        createdAt: now,
        updatedAt: now,
      });
      created.push('main-navbar');
    }

    return { created };
  }

  async syncMenuWithSchema(
    menuId: string,
    options: OperationOptions = {},
  ): Promise<SyncMenuResult> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'menus'))) {
      deny(req, 'Permission denied to manage menus');
    }

    const menuDoc = await this.db.findById('menus', menuId);
    if (!menuDoc) {
      throw new NotFoundError(`Menu "${menuId}" not found.`);
    }

    if (menuDoc.location !== 'admin') {
      return { menu: menuDoc, added: [] };
    }

    const existingItems: MenuItemNode[] = Array.isArray(menuDoc.items)
      ? JSON.parse(JSON.stringify(menuDoc.items))
      : [];
    const existingKeys = new Set<string>();
    collectMenuNodeKeys(existingItems, existingKeys);

    const defaults = this.getDefaultAdminMenuItems();
    const added: string[] = [];

    for (const defNode of defaults) {
      if (defNode.type === 'group') {
        const defChildren = Array.isArray(defNode.children)
          ? defNode.children
          : [];
        const missingChildren = defChildren.filter(
          (child) =>
            child.target && !existingKeys.has(`${child.type}:${child.target}`),
        );
        if (missingChildren.length === 0) continue;

        let targetGroup = existingItems.find(
          (item) =>
            item.type === 'group' &&
            (item.id === defNode.id ||
              item.label.toLowerCase() === defNode.label.toLowerCase()),
        );
        if (!targetGroup) {
          targetGroup = {
            ...defNode,
            children: [],
            order: existingItems.length,
          };
          existingItems.push(targetGroup);
        }
        const currentChildren = Array.isArray(targetGroup.children)
          ? targetGroup.children
          : [];
        for (const child of missingChildren) {
          currentChildren.push({
            ...child,
            order: currentChildren.length,
          });
          if (child.target) {
            existingKeys.add(`${child.type}:${child.target}`);
          }
          added.push(child.label);
        }
        targetGroup.children = currentChildren;
      } else if (
        defNode.target &&
        !existingKeys.has(`${defNode.type}:${defNode.target}`)
      ) {
        existingItems.push({
          ...defNode,
          order: existingItems.length,
        });
        existingKeys.add(`${defNode.type}:${defNode.target}`);
        added.push(defNode.label);
      }
    }

    if (added.length === 0) {
      return { menu: menuDoc, added: [] };
    }

    const updated = await this.db.update('menus', menuId, {
      items: existingItems,
      updatedAt: new Date().toISOString(),
    });

    if (!req.overrideAccess) {
      await this.recordAudit({
        action: 'update',
        resource: 'menus',
        resourceId: menuId,
        req,
        details: { synced: added },
      });
    }

    return {
      menu: updated ?? { ...menuDoc, items: existingItems },
      added,
    };
  }

  async getPublicForm(slug: string): Promise<PublicFormDefinition> {
    const form = await this.db.findOne('forms', {
      and: [{ slug: { equals: slug } }, { active: { equals: true } }],
    });
    if (!form) {
      throw new NotFoundError(`Form "${slug}" not found or inactive.`);
    }
    const fields = Array.isArray(form.fields)
      ? (form.fields as FormFieldDefinition[])
      : [];
    return {
      id: form.id,
      name: String(form.name ?? ''),
      slug: String(form.slug ?? ''),
      description:
        typeof form.description === 'string' ? form.description : null,
      fields,
      submitLabel:
        typeof form.submitLabel === 'string' && form.submitLabel.trim()
          ? form.submitLabel
          : 'Submit',
      successMessage:
        typeof form.successMessage === 'string' && form.successMessage.trim()
          ? form.successMessage
          : 'Thank you! Your submission has been received.',
      honeypotField:
        typeof form.honeypotField === 'string' && form.honeypotField.trim()
          ? form.honeypotField.trim()
          : null,
    };
  }

  async submitForm(
    slug: string,
    payload: Record<string, unknown>,
    meta: { ipAddress?: string; userAgent?: string } = {},
  ): Promise<FormSubmitResult> {
    const form = await this.db.findOne('forms', {
      and: [{ slug: { equals: slug } }, { active: { equals: true } }],
    });
    if (!form) {
      throw new NotFoundError(`Form "${slug}" not found or inactive.`);
    }

    const successMessage =
      typeof form.successMessage === 'string' && form.successMessage.trim()
        ? form.successMessage
        : 'Thank you! Your submission has been received.';

    const honeypotField =
      typeof form.honeypotField === 'string' && form.honeypotField.trim()
        ? form.honeypotField.trim()
        : null;
    if (
      honeypotField &&
      typeof payload[honeypotField] === 'string' &&
      (payload[honeypotField] as string).trim().length > 0
    ) {
      return {
        ok: true,
        id: null,
        message: successMessage,
        spamFiltered: true,
      };
    }

    const fields = Array.isArray(form.fields)
      ? (form.fields as FormFieldDefinition[])
      : [];
    const cleanData: Record<string, unknown> = {};
    const issues: ValidationIssue[] = [];
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    for (const def of fields) {
      if (!def || typeof def.name !== 'string' || !def.name.trim()) continue;
      const fieldName = def.name.trim();
      const label = def.label || fieldName;
      const raw = payload[fieldName];

      if (def.type === 'checkbox') {
        const boolVal =
          raw === true ||
          raw === 'true' ||
          raw === 'on' ||
          raw === 1 ||
          raw === '1';
        if (def.required && !boolVal) {
          issues.push({
            path: fieldName,
            message: `${label} is required.`,
          });
        }
        cleanData[fieldName] = boolVal;
        continue;
      }

      if (def.type === 'number') {
        const isEmpty =
          raw === undefined || raw === null || String(raw).trim() === '';
        if (isEmpty) {
          if (def.required) {
            issues.push({
              path: fieldName,
              message: `${label} is required.`,
            });
          } else {
            cleanData[fieldName] = null;
          }
          continue;
        }
        const num = Number(raw);
        if (!Number.isFinite(num)) {
          issues.push({
            path: fieldName,
            message: `${label} must be a valid number.`,
          });
          continue;
        }
        cleanData[fieldName] = num;
        continue;
      }

      const strVal =
        raw === undefined || raw === null ? '' : String(raw).trim();
      if (!strVal) {
        if (def.required) {
          issues.push({
            path: fieldName,
            message: `${label} is required.`,
          });
        } else {
          cleanData[fieldName] = '';
        }
        continue;
      }

      if (def.type === 'email' && !emailPattern.test(strVal)) {
        issues.push({
          path: fieldName,
          message: `${label} must be a valid email address.`,
        });
        continue;
      }

      if (
        def.type === 'select' &&
        Array.isArray(def.options) &&
        def.options.length > 0 &&
        !def.options.includes(strVal)
      ) {
        issues.push({
          path: fieldName,
          message: `${label} must be one of the allowed options.`,
        });
        continue;
      }

      cleanData[fieldName] = strVal;
    }

    if (issues.length > 0) {
      throw new ValidationError(issues);
    }

    const now = new Date().toISOString();
    const submission = await this.db.create('form_submissions', {
      formId: form.id,
      formSlug: String(form.slug),
      status: 'unread',
      data: cleanData,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      createdAt: now,
      updatedAt: now,
    });

    await this.recordAnalyticsEvent({
      path: `/forms/${String(form.slug)}`,
      eventType: 'form_submit',
      userAgent: meta.userAgent ?? null,
      timestamp: now,
    }).catch(() => {});

    if (
      typeof form.notifyEmail === 'string' &&
      form.notifyEmail.trim() &&
      this.email.isConfigured()
    ) {
      try {
        const formName = String(form.name ?? form.slug);
        const rowsHtml = Object.entries(cleanData)
          .map(
            ([k, v]) =>
              `<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600">${escapeHtmlBasic(k)}</td><td style="padding:6px 10px;border:1px solid #e5e7eb">${escapeHtmlBasic(String(v ?? ''))}</td></tr>`,
          )
          .join('');
        const textLines = Object.entries(cleanData).map(
          ([k, v]) => `${k}: ${String(v ?? '')}`,
        );
        await this.config.email!.send({
          to: form.notifyEmail.trim(),
          subject: `New submission: ${formName}`,
          text: [`Form: ${formName}`, '', ...textLines].join('\n'),
          html: `<div style="font-family:sans-serif;max-width:600px"><h2 style="margin:0 0 12px">New submission: ${escapeHtmlBasic(formName)}</h2><table style="border-collapse:collapse;width:100%">${rowsHtml}</table></div>`,
        });
      } catch {
        // Notification failure must not block form submission storage.
      }
    }

    return {
      ok: true,
      id: submission.id,
      message: successMessage,
    };
  }

  async resolveRedirect(
    pathname: string,
    options: { trackHit?: boolean } = {},
  ): Promise<ResolvedRedirect> {
    const fromPath = normalizeRedirectPath(pathname);
    const hit = await this.db.findOne('redirects', {
      and: [{ fromPath: { equals: fromPath } }, { active: { equals: true } }],
    });
    if (!hit) {
      return { matched: false };
    }

    if (options.trackHit !== false) {
      try {
        await this.db.update('redirects', hit.id, {
          hitCount: Number(hit.hitCount ?? 0) + 1,
        });
      } catch {
        // Hit tracking is best-effort.
      }
    }

    return {
      matched: true,
      id: hit.id,
      fromPath: String(hit.fromPath),
      toUrl: String(hit.toUrl),
      statusCode: String(hit.statusCode) === '302' ? 302 : 301,
    };
  }

  async globalSearch(
    query: string,
    options: { req?: RequestContext; limitPerCollection?: number } = {},
  ): Promise<GlobalSearchHit[]> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.user && !req.overrideAccess) {
      throw new UnauthorizedError();
    }
    const q = query.trim();
    if (!q) return [];

    const limit = Math.max(1, Math.min(10, Math.floor(options.limitPerCollection ?? 5)));
    const perms = req.overrideAccess
      ? null
      : await this.getUserPermissions(req);

    const localeSet = this.config.localization
      ? new Set(this.config.localization.locales.map((l) => l.code))
      : null;
    const defaultLocale = this.config.localization?.defaultLocale ?? 'en';

    const readText = (raw: unknown): string | null => {
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
      if (
        raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        localeSet
      ) {
        const obj = raw as Record<string, unknown>;
        const keys = Object.keys(obj);
        if (keys.length > 0 && keys.every((k) => localeSet.has(k))) {
          const preferred = obj[defaultLocale];
          if (typeof preferred === 'string' && preferred.trim()) {
            return preferred.trim();
          }
          for (const k of keys) {
            const v = obj[k];
            if (typeof v === 'string' && v.trim()) return v.trim();
          }
        }
      }
      return null;
    };

    const candidateCollections = this.config.collections.filter(
      (col) =>
        !col.system &&
        !col.admin?.hidden &&
        (perms === null || perms.collections[col.slug]?.read !== false),
    );

    const tasks = candidateCollections.map(async (col): Promise<GlobalSearchHit[]> => {
      const res = await this.find(
        col.slug,
        { search: q, limit, page: 1 },
        { req },
      ).catch(() => null);
      if (!res) return [];
      const colLabel = col.pluralLabel ?? col.label ?? col.slug;
      const titleKey = col.admin?.useAsTitle;
      return res.docs.map((doc) => {
        const title =
          (titleKey ? readText(doc[titleKey]) : null) ??
          readText(doc.title) ??
          readText(doc.name) ??
          doc.id;
        const subtitle = readText(doc.slug) ?? colLabel;
        return {
          kind: 'document',
          collection: col.slug,
          collectionLabel: colLabel,
          id: doc.id,
          title,
          subtitle,
          ...(typeof doc.status === 'string' ? { status: doc.status } : {}),
          path: `/collections/${col.slug}/${doc.id}`,
        };
      });
    });

    const mediaTask = this.find(
      'media',
      { search: q, limit, page: 1 },
      { req },
    )
      .then((res): GlobalSearchHit[] =>
        res.docs.map((doc) => ({
          kind: 'media',
          collection: 'media',
          collectionLabel: 'Media',
          id: doc.id,
          title: String(doc.filename ?? doc.id),
          subtitle:
            typeof doc.mimeType === 'string' ? doc.mimeType : undefined,
          path: '/media',
        })),
      )
      .catch((): GlobalSearchHit[] => []);

    const groups = await Promise.all([...tasks, mediaTask]);
    return groups.flat();
  }

  private validateDynamicContentType(
    input: Record<string, unknown>,
    opts: { isUpdate: boolean; existingSlug?: string },
  ): {
    slug: string;
    label: string;
    pluralLabel: string;
    description: string | null;
    drafts: boolean;
    softDelete: boolean;
    versions: boolean;
    publicRead: boolean;
    fields: FieldDefinition[];
    admin: CollectionAdminConfig;
  } {
    const issues: ValidationIssue[] = [];
    const slug = opts.isUpdate
      ? String(opts.existingSlug ?? '')
      : String(input.slug ?? '').trim();

    if (opts.isUpdate && input.slug !== undefined && String(input.slug).trim() !== slug) {
      issues.push({
        path: 'slug',
        message: 'Content type slug cannot be changed after creation.',
      });
    }

    if (!opts.isUpdate) {
      if (!DYNAMIC_SLUG_REGEX.test(slug)) {
        issues.push({
          path: 'slug',
          message:
            'Slug must start with a lowercase letter and contain only lowercase letters, numbers, "-" or "_".',
        });
      } else if (SYSTEM_COLLECTION_SLUGS.has(slug)) {
        issues.push({
          path: 'slug',
          message: `Slug "${slug}" is reserved for a built-in system collection.`,
        });
      } else if (this.staticCollectionSlugs.has(slug)) {
        issues.push({
          path: 'slug',
          message: `Slug "${slug}" is already defined in code config.`,
        });
      }
    }

    const label = String(input.label ?? '').trim();
    if (!label) {
      issues.push({ path: 'label', message: 'Label is required.' });
    }
    const pluralLabel = String(input.pluralLabel ?? '').trim() || `${label}s`;
    const description =
      typeof input.description === 'string' && input.description.trim()
        ? input.description.trim()
        : null;

    const rawFields = Array.isArray(input.fields) ? input.fields : [];
    if (rawFields.length === 0) {
      issues.push({
        path: 'fields',
        message: 'At least one field is required.',
      });
    }

    const seenNames = new Set<string>();
    const validatedFields: FieldDefinition[] = [];
    for (let i = 0; i < rawFields.length; i++) {
      const f = rawFields[i] as Record<string, unknown> | null;
      if (!f || typeof f !== 'object') {
        issues.push({ path: `fields.${i}`, message: 'Field must be an object.' });
        continue;
      }
      const name = String(f.name ?? '').trim();
      const type = String(f.type ?? '').trim();
      if (!DYNAMIC_FIELD_NAME_REGEX.test(name)) {
        issues.push({
          path: `fields.${i}.name`,
          message: `Field name "${name}" must start with a letter and contain only letters, numbers, or "_".`,
        });
        continue;
      }
      if (RESERVED_FIELD_NAMES.has(name)) {
        issues.push({
          path: `fields.${i}.name`,
          message: `Field name "${name}" is reserved by rvcms.`,
        });
        continue;
      }
      if (seenNames.has(name)) {
        issues.push({
          path: `fields.${i}.name`,
          message: `Duplicate field name "${name}".`,
        });
        continue;
      }
      if (!ALLOWED_DYNAMIC_FIELD_TYPES.has(type)) {
        issues.push({
          path: `fields.${i}.type`,
          message: `Unsupported field type "${type}".`,
        });
        continue;
      }
      seenNames.add(name);

      const base: Record<string, unknown> = {
        name,
        type,
        ...(typeof f.label === 'string' && f.label.trim()
          ? { label: f.label.trim() }
          : {}),
        ...(typeof f.description === 'string' && f.description.trim()
          ? { description: f.description.trim() }
          : {}),
        ...(f.required ? { required: true } : {}),
        ...(f.unique ? { unique: true } : {}),
        ...(f.indexed ? { indexed: true } : {}),
        ...(f.localized ? { localized: true } : {}),
        ...(f.admin && typeof f.admin === 'object' ? { admin: f.admin } : {}),
      };

      if (type === 'select') {
        const rawOpts = Array.isArray(f.options) ? f.options : [];
        const options = rawOpts
          .map((o) => {
            if (typeof o === 'string') {
              const v = o.trim();
              return v ? { label: v, value: v } : null;
            }
            if (o && typeof o === 'object') {
              const obj = o as { label?: unknown; value?: unknown };
              const value = String(obj.value ?? obj.label ?? '').trim();
              const optLabel = String(obj.label ?? value).trim();
              return value ? { label: optLabel, value } : null;
            }
            return null;
          })
          .filter((x): x is { label: string; value: string } => x !== null);
        if (options.length === 0) {
          issues.push({
            path: `fields.${i}.options`,
            message: `Select field "${name}" must have at least one option.`,
          });
          continue;
        }
        base.options = options;
        if (f.multiple) base.multiple = true;
      } else if (type === 'relation') {
        const relationTo = String(f.relationTo ?? '').trim();
        if (
          !relationTo ||
          (!this.config.collectionMap.has(relationTo) && relationTo !== slug)
        ) {
          issues.push({
            path: `fields.${i}.relationTo`,
            message: `Relation field "${name}" references unknown collection "${relationTo}".`,
          });
          continue;
        }
        base.relationTo = relationTo;
        if (f.multiple) base.multiple = true;
      } else if (type === 'slug') {
        if (typeof f.from === 'string' && f.from.trim()) {
          base.from = f.from.trim();
        }
      } else if (type === 'richtext') {
        base.format =
          f.format === 'html' || f.format === 'markdown'
            ? f.format
            : 'tiptap-json';
      } else if (type === 'date') {
        if (f.includeTime) base.includeTime = true;
      } else if (type === 'number') {
        if (f.integer) base.integer = true;
      } else if (type === 'media') {
        if (f.multiple) base.multiple = true;
      } else if (type === 'array') {
        const subRaw = Array.isArray(f.fields) ? f.fields : [];
        if (subRaw.length === 0) {
          issues.push({
            path: `fields.${i}.fields`,
            message: `Array field "${name}" must have at least one sub-field.`,
          });
          continue;
        }
        base.fields = this.validateDynamicFieldsRecursive(
          subRaw,
          `fields.${i}.fields`,
          slug,
          issues,
        );
      } else if (type === 'blocks') {
        const rawBlocks = Array.isArray(f.blocks) ? f.blocks : [];
        if (rawBlocks.length === 0) {
          issues.push({
            path: `fields.${i}.blocks`,
            message: `Blocks field "${name}" must define at least one block type.`,
          });
          continue;
        }
        const seenBlockTypes = new Set<string>();
        const validatedBlocks: Array<{
          type: string;
          label?: string;
          fields: FieldDefinition[];
        }> = [];
        for (let b = 0; b < rawBlocks.length; b++) {
          const blk = rawBlocks[b] as Record<string, unknown> | null;
          if (!blk || typeof blk !== 'object') {
            issues.push({
              path: `fields.${i}.blocks.${b}`,
              message: 'Block definition must be an object.',
            });
            continue;
          }
          const blkType = String(blk.type ?? '').trim();
          if (!DYNAMIC_SLUG_REGEX.test(blkType)) {
            issues.push({
              path: `fields.${i}.blocks.${b}.type`,
              message: `Block type "${blkType}" must match ${DYNAMIC_SLUG_REGEX.source}.`,
            });
            continue;
          }
          if (seenBlockTypes.has(blkType)) {
            issues.push({
              path: `fields.${i}.blocks.${b}.type`,
              message: `Duplicate block type "${blkType}".`,
            });
            continue;
          }
          seenBlockTypes.add(blkType);
          const blkFieldsRaw = Array.isArray(blk.fields) ? blk.fields : [];
          if (blkFieldsRaw.length === 0) {
            issues.push({
              path: `fields.${i}.blocks.${b}.fields`,
              message: `Block "${blkType}" must have at least one field.`,
            });
            continue;
          }
          validatedBlocks.push({
            type: blkType,
            ...(typeof blk.label === 'string' && blk.label.trim()
              ? { label: blk.label.trim() }
              : {}),
            fields: this.validateDynamicFieldsRecursive(
              blkFieldsRaw,
              `fields.${i}.blocks.${b}.fields`,
              slug,
              issues,
            ),
          });
        }
        base.blocks = validatedBlocks;
      }

      validatedFields.push(base as unknown as FieldDefinition);
    }

    for (const f of validatedFields) {
      if (f.type === 'slug' && f.from && !seenNames.has(f.from)) {
        issues.push({
          path: 'fields',
          message: `Slug field "${f.name}" references unknown source field "${f.from}".`,
        });
      }
    }

    if (issues.length > 0) {
      throw new ValidationError(issues);
    }

    const rawAdmin =
      input.admin && typeof input.admin === 'object' && !Array.isArray(input.admin)
        ? (input.admin as Record<string, unknown>)
        : {};
    const useAsTitle =
      typeof rawAdmin.useAsTitle === 'string' && seenNames.has(rawAdmin.useAsTitle)
        ? rawAdmin.useAsTitle
        : (validatedFields.find((f) => f.type === 'text')?.name ??
          validatedFields[0]?.name);
    const listColumns =
      Array.isArray(rawAdmin.listColumns) && rawAdmin.listColumns.length > 0
        ? (rawAdmin.listColumns as unknown[]).map(String).filter((c) => seenNames.has(c))
        : validatedFields
            .filter(
              (f) =>
                f.type !== 'richtext' &&
                f.type !== 'json' &&
                f.type !== 'array' &&
                f.type !== 'blocks',
            )
            .slice(0, 4)
            .map((f) => f.name);
    const previewPath =
      typeof rawAdmin.previewPath === 'string' && rawAdmin.previewPath.trim()
        ? rawAdmin.previewPath.trim()
        : undefined;

    return {
      slug,
      label,
      pluralLabel,
      description,
      drafts: input.drafts !== false,
      softDelete: Boolean(input.softDelete),
      versions: Boolean(input.versions),
      publicRead: input.publicRead !== false,
      fields: validatedFields,
      admin: {
        ...(useAsTitle ? { useAsTitle } : {}),
        ...(listColumns.length > 0 ? { listColumns } : {}),
        ...(previewPath ? { previewPath } : {}),
        defaultSort: '-createdAt',
      },
    };
  }

  private validateDynamicFieldsRecursive(
    rawFields: unknown[],
    pathPrefix: string,
    ownerSlug: string,
    issues: ValidationIssue[],
  ): FieldDefinition[] {
    const seenNames = new Set<string>();
    const out: FieldDefinition[] = [];
    for (let i = 0; i < rawFields.length; i++) {
      const f = rawFields[i] as Record<string, unknown> | null;
      if (!f || typeof f !== 'object') {
        issues.push({
          path: `${pathPrefix}.${i}`,
          message: 'Field must be an object.',
        });
        continue;
      }
      const name = String(f.name ?? '').trim();
      const type = String(f.type ?? '').trim();
      if (!DYNAMIC_FIELD_NAME_REGEX.test(name)) {
        issues.push({
          path: `${pathPrefix}.${i}.name`,
          message: `Field name "${name}" must start with a letter and contain only letters, numbers, or "_".`,
        });
        continue;
      }
      if (RESERVED_FIELD_NAMES.has(name)) {
        issues.push({
          path: `${pathPrefix}.${i}.name`,
          message: `Field name "${name}" is reserved by rvcms.`,
        });
        continue;
      }
      if (seenNames.has(name)) {
        issues.push({
          path: `${pathPrefix}.${i}.name`,
          message: `Duplicate field name "${name}".`,
        });
        continue;
      }
      if (!ALLOWED_DYNAMIC_FIELD_TYPES.has(type)) {
        issues.push({
          path: `${pathPrefix}.${i}.type`,
          message: `Unsupported field type "${type}".`,
        });
        continue;
      }
      seenNames.add(name);

      const base: Record<string, unknown> = {
        name,
        type,
        ...(typeof f.label === 'string' && f.label.trim()
          ? { label: f.label.trim() }
          : {}),
        ...(f.required ? { required: true } : {}),
        ...(f.localized ? { localized: true } : {}),
      };

      if (type === 'select') {
        const rawOpts = Array.isArray(f.options) ? f.options : [];
        const options = rawOpts
          .map((o) => {
            if (typeof o === 'string') {
              const v = o.trim();
              return v ? { label: v, value: v } : null;
            }
            if (o && typeof o === 'object') {
              const obj = o as { label?: unknown; value?: unknown };
              const value = String(obj.value ?? obj.label ?? '').trim();
              const optLabel = String(obj.label ?? value).trim();
              return value ? { label: optLabel, value } : null;
            }
            return null;
          })
          .filter((x): x is { label: string; value: string } => x !== null);
        if (options.length === 0) {
          issues.push({
            path: `${pathPrefix}.${i}.options`,
            message: `Select field "${name}" must have at least one option.`,
          });
          continue;
        }
        base.options = options;
      } else if (type === 'relation') {
        const relationTo = String(f.relationTo ?? '').trim();
        if (
          !relationTo ||
          (!this.config.collectionMap.has(relationTo) && relationTo !== ownerSlug)
        ) {
          issues.push({
            path: `${pathPrefix}.${i}.relationTo`,
            message: `Relation field "${name}" references unknown collection "${relationTo}".`,
          });
          continue;
        }
        base.relationTo = relationTo;
      } else if (type === 'richtext') {
        base.format =
          f.format === 'html' || f.format === 'markdown'
            ? f.format
            : 'tiptap-json';
      } else if (type === 'array') {
        const subRaw = Array.isArray(f.fields) ? f.fields : [];
        base.fields = this.validateDynamicFieldsRecursive(
          subRaw,
          `${pathPrefix}.${i}.fields`,
          ownerSlug,
          issues,
        );
      } else if (type === 'blocks') {
        const blkRaw = Array.isArray(f.blocks) ? f.blocks : [];
        base.blocks = blkRaw
          .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
          .map((b, bIdx) => ({
            type: String(b.type ?? '').trim(),
            ...(typeof b.label === 'string' && b.label.trim()
              ? { label: b.label.trim() }
              : {}),
            fields: this.validateDynamicFieldsRecursive(
              Array.isArray(b.fields) ? b.fields : [],
              `${pathPrefix}.${i}.blocks.${bIdx}.fields`,
              ownerSlug,
              issues,
            ),
          }));
      }

      out.push(base as unknown as FieldDefinition);
    }
    return out;
  }

  private buildDynamicCollectionConfig(doc: BaseDocument): CollectionConfig {
    const drafts = doc.drafts !== false;
    const publicRead = doc.publicRead !== false;
    const fields = Array.isArray(doc.fields)
      ? (doc.fields as FieldDefinition[])
      : [];
    const admin =
      doc.admin && typeof doc.admin === 'object' && !Array.isArray(doc.admin)
        ? (doc.admin as CollectionAdminConfig)
        : undefined;

    return {
      slug: String(doc.slug),
      label: typeof doc.label === 'string' ? doc.label : String(doc.slug),
      pluralLabel:
        typeof doc.pluralLabel === 'string' ? doc.pluralLabel : undefined,
      description:
        typeof doc.description === 'string' ? doc.description : undefined,
      drafts,
      softDelete: Boolean(doc.softDelete),
      versions: Boolean(doc.versions),
      timestamps: true,
      fields,
      admin,
      access: {
        read: ({ req }) => {
          if (req.user) return true;
          if (!publicRead) return false;
          return drafts ? { status: { equals: 'published' } } : true;
        },
        create: ({ req }) =>
          req.user?.role === 'admin' || req.user?.role === 'editor',
        update: ({ req }) =>
          req.user?.role === 'admin' || req.user?.role === 'editor',
        delete: ({ req }) => req.user?.role === 'admin',
      },
    };
  }

  private registerDynamicCollection(doc: BaseDocument): void {
    let colConfig = this.buildDynamicCollectionConfig(doc);
    for (const plugin of this.config.plugins) {
      if (plugin.extendCollection) {
        colConfig = plugin.extendCollection(colConfig, this.config);
      }
    }
    const existingIdx = this.config.collections.findIndex(
      (c) => c.slug === colConfig.slug,
    );
    if (existingIdx >= 0) {
      this.config.collections[existingIdx] = colConfig;
    } else {
      this.config.collections.push(colConfig);
    }
    (this.config.collectionMap as Map<string, CollectionConfig>).set(
      colConfig.slug,
      colConfig,
    );
    this.collectionSchemas.set(colConfig.slug, {
      create: buildCollectionSchema(
        colConfig,
        'create',
        this.config.localization,
      ),
      update: buildCollectionSchema(
        colConfig,
        'update',
        this.config.localization,
      ),
    });
    this.dynamicCollectionSlugs.add(colConfig.slug);
  }

  private unregisterDynamicCollection(slug: string): void {
    const idx = this.config.collections.findIndex((c) => c.slug === slug);
    if (idx >= 0) {
      this.config.collections.splice(idx, 1);
    }
    (this.config.collectionMap as Map<string, CollectionConfig>).delete(slug);
    this.collectionSchemas.delete(slug);
    this.dynamicCollectionSlugs.delete(slug);
  }

  async refreshDynamicContentTypes(): Promise<void> {
    await this.loadDynamicContentTypes();
  }

  private async loadDynamicContentTypes(): Promise<void> {
    try {
      const res = await this.db.find(
        'content_types',
        normalizeFindQuery({ sort: 'label', page: 1, limit: 200 }),
      );
      if (res.docs.length === 0) return;
      let loadedAny = false;
      for (const doc of res.docs) {
        const slug = String(doc.slug ?? '').trim();
        if (
          !slug ||
          SYSTEM_COLLECTION_SLUGS.has(slug) ||
          this.staticCollectionSlugs.has(slug)
        ) {
          continue;
        }
        this.registerDynamicCollection(doc);
        loadedAny = true;
      }
      if (loadedAny) {
        await this.db.syncSchema(this.config);
      }
    } catch {
      // Dynamic content type loading is best-effort on fresh databases.
    }
  }

  async listContentTypes(
    options: OperationOptions = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'content_types'))) {
      deny(req, 'Permission denied to manage content types');
    }
    return this.db.find(
      'content_types',
      normalizeFindQuery({ sort: 'label', page: 1, limit: 200 }),
    );
  }

  async createContentType(
    input: Record<string, unknown>,
    options: OperationOptions = {},
  ): Promise<BaseDocument> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'content_types'))) {
      deny(req, 'Permission denied to manage content types');
    }

    const validated = this.validateDynamicContentType(input, {
      isUpdate: false,
    });
    const existing = await this.db.findOne('content_types', {
      slug: { equals: validated.slug },
    });
    if (existing || this.config.collectionMap.has(validated.slug)) {
      throw new ConflictError(
        `A content type with slug "${validated.slug}" already exists.`,
      );
    }

    const now = new Date().toISOString();
    const doc = await this.db.create('content_types', {
      ...validated,
      createdAt: now,
      updatedAt: now,
    });
    this.registerDynamicCollection(doc);
    await this.db.syncSchema(this.config);

    if (!req.overrideAccess) {
      await this.recordAudit({
        action: 'create',
        resource: 'content_types',
        resourceId: doc.id,
        req,
        details: { slug: validated.slug, fields: validated.fields.length },
      });
    }
    return doc;
  }

  async updateContentType(
    id: string,
    input: Record<string, unknown>,
    options: OperationOptions = {},
  ): Promise<BaseDocument> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'content_types'))) {
      deny(req, 'Permission denied to manage content types');
    }

    const existing = await this.db.findById('content_types', id);
    if (!existing) {
      throw new NotFoundError(`Content type "${id}" not found.`);
    }

    const merged: Record<string, unknown> = {
      ...existing,
      ...input,
    };
    const validated = this.validateDynamicContentType(merged, {
      isUpdate: true,
      existingSlug: String(existing.slug),
    });

    const updated = await this.db.update('content_types', id, {
      ...validated,
      updatedAt: new Date().toISOString(),
    });
    const nextDoc = updated ?? { ...existing, ...validated };
    this.registerDynamicCollection(nextDoc);
    await this.db.syncSchema(this.config);

    if (!req.overrideAccess) {
      await this.recordAudit({
        action: 'update',
        resource: 'content_types',
        resourceId: id,
        req,
        details: { slug: validated.slug, fields: validated.fields.length },
      });
    }
    return nextDoc;
  }

  async deleteContentType(
    id: string,
    options: OperationOptions = {},
  ): Promise<boolean> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'content_types'))) {
      deny(req, 'Permission denied to manage content types');
    }

    const existing = await this.db.findById('content_types', id);
    if (!existing) {
      throw new NotFoundError(`Content type "${id}" not found.`);
    }

    const deleted = await this.db.delete('content_types', id);
    if (deleted) {
      this.unregisterDynamicCollection(String(existing.slug));
      if (!req.overrideAccess) {
        await this.recordAudit({
          action: 'delete',
          resource: 'content_types',
          resourceId: id,
          req,
          details: { slug: existing.slug },
        });
      }
    }
    return deleted;
  }

  // Editorial Notes / Comments
  async listDocumentComments(
    collectionSlug: string,
    docId: string,
    options: OperationOptions = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveCollectionAccess(collection, 'read', req, { id: docId });
    return this.db.find(
      'document_comments',
      normalizeFindQuery({
        where: {
          and: [
            { collection: { equals: collectionSlug } },
            { documentId: { equals: docId } },
          ],
        },
        sort: '-createdAt',
        page: 1,
        limit: 100,
      }),
    );
  }

  async addDocumentComment(
    collectionSlug: string,
    docId: string,
    body: string,
    options: OperationOptions = {},
  ): Promise<BaseDocument> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.user) {
      throw new UnauthorizedError();
    }
    await this.resolveCollectionAccess(collection, 'read', req, { id: docId });
    const trimmed = body.trim();
    if (!trimmed) {
      throw new ValidationError([
        { path: 'body', message: 'Comment body cannot be empty.' },
      ]);
    }
    const now = new Date().toISOString();
    return this.db.create('document_comments', {
      collection: collectionSlug,
      documentId: docId,
      body: trimmed,
      resolved: false,
      authorId: req.user.id,
      authorEmail: req.user.email,
      authorName: req.user.name ?? req.user.email,
      createdAt: now,
      updatedAt: now,
    });
  }

  async toggleDocumentCommentResolved(
    collectionSlug: string,
    docId: string,
    commentId: string,
    resolved: boolean,
    options: OperationOptions = {},
  ): Promise<BaseDocument> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.user) {
      throw new UnauthorizedError();
    }
    await this.resolveCollectionAccess(collection, 'read', req, { id: docId });
    const existing = await this.db.findById('document_comments', commentId);
    if (
      !existing ||
      existing.collection !== collectionSlug ||
      existing.documentId !== docId
    ) {
      throw new NotFoundError(`Comment "${commentId}" not found.`);
    }
    const updated = await this.db.update('document_comments', commentId, {
      resolved: Boolean(resolved),
      updatedAt: new Date().toISOString(),
    });
    return updated ?? { ...existing, resolved: Boolean(resolved) };
  }

  async deleteDocumentComment(
    collectionSlug: string,
    docId: string,
    commentId: string,
    options: OperationOptions = {},
  ): Promise<boolean> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const existing = await this.db.findById('document_comments', commentId);
    if (
      !existing ||
      existing.collection !== collectionSlug ||
      existing.documentId !== docId
    ) {
      throw new NotFoundError(`Comment "${commentId}" not found.`);
    }
    if (req.user.role !== 'admin' && existing.authorId !== req.user.id) {
      throw new ForbiddenError('Only the comment author or an admin can delete it.');
    }
    return this.db.delete('document_comments', commentId);
  }

  // System Diagnostics & Full JSON Backup / Restore
  async getSystemDiagnostics(
    options: OperationOptions = {},
  ): Promise<SystemDiagnosticsSummary> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'system'))) {
      deny(req, 'Permission denied to view system diagnostics');
    }

    const userCols = this.config.collections.filter((c) => !c.system);
    const collectionCounts = await Promise.all(
      userCols.map(async (col) => ({
        slug: col.slug,
        label: col.pluralLabel ?? col.label ?? col.slug,
        dynamic: this.dynamicCollectionSlugs.has(col.slug),
        count: await this.db.count(col.slug).catch(() => 0),
      })),
    );

    const sysSlugs = [
      'users',
      'roles',
      'menus',
      'forms',
      'form_submissions',
      'redirects',
      'webhooks',
      'content_types',
      'media',
      'audit_logs',
      'document_comments',
    ];
    const systemCounts: Record<string, number> = {};
    await Promise.all(
      sysSlugs.map(async (s) => {
        systemCounts[s] = await this.db.count(s).catch(() => 0);
      }),
    );

    let totalMediaBytes = 0;
    for (let page = 1; page <= 50; page++) {
      const res = await this.db
        .find('media', normalizeFindQuery({ page, limit: 100 }))
        .catch(() => null);
      if (!res) break;
      for (const doc of res.docs) {
        totalMediaBytes += Number(doc.size ?? 0) || 0;
      }
      if (!res.hasNextPage) break;
    }

    const activeTheme = await this.getActiveTheme().catch(
      () => this.config.admin.theme.defaultTheme,
    );

    let emailVerified = false;
    if (this.email.isConfigured()) {
      emailVerified = await this.email.verify().catch(() => false);
    }

    return {
      db: { name: this.db.name, dialect: this.db.dialect },
      storage: this.config.storage
        ? {
            name: this.config.storage.name,
            provider: this.config.storage.provider,
            supportsPresignedUpload: this.config.storage.supportsPresignedUpload,
          }
        : null,
      email: this.config.email
        ? {
            name: this.config.email.name,
            provider: this.config.email.provider,
            configured: this.email.isConfigured(),
            verified: emailVerified,
          }
        : null,
      localization: this.config.localization ?? null,
      activeTheme,
      counts: {
        collections: collectionCounts,
        system: systemCounts,
      },
      totalMediaBytes,
      plugins: this.getPluginSummaries(),
      nodeVersion:
        typeof process !== 'undefined' && process.version
          ? process.version
          : 'unknown',
      uptimeSeconds:
        typeof process !== 'undefined' && typeof process.uptime === 'function'
          ? Math.floor(process.uptime())
          : 0,
      timestamp: new Date().toISOString(),
    };
  }

  private async dumpCollectionAll(slug: string): Promise<BaseDocument[]> {
    const docs: BaseDocument[] = [];
    for (let page = 1; page <= 100; page++) {
      const res = await this.db.find(
        slug,
        normalizeFindQuery({ page, limit: 100 }),
      );
      docs.push(...res.docs);
      if (!res.hasNextPage) break;
    }
    return docs;
  }

  async exportFullBackup(
    options: OperationOptions = {},
  ): Promise<FullBackupSnapshot> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'system'))) {
      deny(req, 'Permission denied to export backup');
    }

    const [contentTypes, allRoles, menus, forms, redirects] = await Promise.all([
      this.dumpCollectionAll('content_types'),
      this.dumpCollectionAll('roles'),
      this.dumpCollectionAll('menus'),
      this.dumpCollectionAll('forms'),
      this.dumpCollectionAll('redirects'),
    ]);

    const collections: Record<string, BaseDocument[]> = {};
    for (const col of this.config.collections) {
      if (col.system) continue;
      collections[col.slug] = await this.dumpCollectionAll(col.slug);
    }

    const globals: Record<string, Record<string, unknown>> = {};
    for (const g of this.config.globals) {
      globals[g.slug] = (await this.db.getGlobal(g.slug)) ?? {};
    }

    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      dbDialect: this.db.dialect,
      contentTypes,
      collections,
      globals,
      roles: allRoles.filter((r) => !r.isSystem),
      menus,
      forms,
      redirects,
    };
  }

  async restoreFullBackup(
    snapshot: Partial<FullBackupSnapshot>,
    options: OperationOptions & { dryRun?: boolean } = {},
  ): Promise<RestoreBackupResult> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'system'))) {
      deny(req, 'Permission denied to restore backup');
    }

    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      snapshot.version !== '1.0'
    ) {
      throw new ValidationError([
        { path: 'version', message: 'Invalid backup snapshot format (expected version "1.0").' },
      ]);
    }

    const dryRun = Boolean(options.dryRun);
    const result: RestoreBackupResult = {
      dryRun,
      contentTypesCreated: 0,
      documentsCreated: 0,
      documentsUpdated: 0,
      globalsUpdated: 0,
      rolesRestored: 0,
      menusRestored: 0,
      formsRestored: 0,
      redirectsRestored: 0,
      errors: [],
    };
    const overrideReq: RequestContext = {
      user: req.user,
      overrideAccess: true,
    };

    const incomingCTs = Array.isArray(snapshot.contentTypes)
      ? snapshot.contentTypes
      : [];
    const projectedSlugs = new Set(this.config.collections.map((c) => c.slug));
    for (const ct of incomingCTs) {
      const slug = String(ct.slug ?? '').trim();
      if (!slug || projectedSlugs.has(slug)) continue;
      if (dryRun) {
        projectedSlugs.add(slug);
        result.contentTypesCreated++;
        continue;
      }
      try {
        await this.createContentType(ct, { req: overrideReq });
        projectedSlugs.add(slug);
        result.contentTypesCreated++;
      } catch (err) {
        result.errors.push(
          `ContentType "${slug}": ${err instanceof Error ? err.message : 'failed'}`,
        );
      }
    }

    for (const role of Array.isArray(snapshot.roles) ? snapshot.roles : []) {
      const slug = String(role.slug ?? '').trim();
      if (!slug) continue;
      const existing = await this.db.findOne('roles', { slug: { equals: slug } });
      if (existing) continue;
      if (dryRun) {
        result.rolesRestored++;
        continue;
      }
      try {
        const clean = { ...role };
        delete (clean as { id?: unknown }).id;
        await this.db.create('roles', clean);
        result.rolesRestored++;
      } catch (err) {
        result.errors.push(`Role "${slug}": ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    for (const menu of Array.isArray(snapshot.menus) ? snapshot.menus : []) {
      const slug = String(menu.slug ?? '').trim();
      if (!slug) continue;
      const existing = await this.db.findOne('menus', { slug: { equals: slug } });
      if (existing) continue;
      if (dryRun) {
        result.menusRestored++;
        continue;
      }
      try {
        const clean = { ...menu };
        delete (clean as { id?: unknown }).id;
        await this.db.create('menus', clean);
        result.menusRestored++;
      } catch (err) {
        result.errors.push(`Menu "${slug}": ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    for (const form of Array.isArray(snapshot.forms) ? snapshot.forms : []) {
      const slug = String(form.slug ?? '').trim();
      if (!slug) continue;
      const existing = await this.db.findOne('forms', { slug: { equals: slug } });
      if (existing) continue;
      if (dryRun) {
        result.formsRestored++;
        continue;
      }
      try {
        const clean = { ...form };
        delete (clean as { id?: unknown }).id;
        await this.db.create('forms', clean);
        result.formsRestored++;
      } catch (err) {
        result.errors.push(`Form "${slug}": ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    for (const redir of Array.isArray(snapshot.redirects) ? snapshot.redirects : []) {
      const fromPath = String(redir.fromPath ?? '').trim();
      if (!fromPath) continue;
      const existing = await this.db.findOne('redirects', {
        fromPath: { equals: fromPath },
      });
      if (existing) continue;
      if (dryRun) {
        result.redirectsRestored++;
        continue;
      }
      try {
        const clean = { ...redir };
        delete (clean as { id?: unknown }).id;
        await this.db.create('redirects', clean);
        result.redirectsRestored++;
      } catch (err) {
        result.errors.push(
          `Redirect "${fromPath}": ${err instanceof Error ? err.message : 'failed'}`,
        );
      }
    }

    if (snapshot.globals && typeof snapshot.globals === 'object') {
      for (const [slug, data] of Object.entries(snapshot.globals)) {
        if (!this.config.globalMap.has(slug)) continue;
        if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
        if (dryRun) {
          result.globalsUpdated++;
          continue;
        }
        try {
          await this.db.updateGlobal(slug, data);
          result.globalsUpdated++;
        } catch (err) {
          result.errors.push(
            `Global "${slug}": ${err instanceof Error ? err.message : 'failed'}`,
          );
        }
      }
    }

    if (snapshot.collections && typeof snapshot.collections === 'object') {
      for (const [colSlug, docs] of Object.entries(snapshot.collections)) {
        if (!projectedSlugs.has(colSlug) || !Array.isArray(docs)) continue;
        for (const doc of docs) {
          if (!doc || typeof doc !== 'object') continue;
          const id = typeof doc.id === 'string' && doc.id ? doc.id : null;
          if (dryRun) {
            if (id && this.config.collectionMap.has(colSlug)) {
              const existing = await this.db
                .findById(colSlug, id)
                .catch(() => null);
              if (existing) result.documentsUpdated++;
              else result.documentsCreated++;
            } else {
              result.documentsCreated++;
            }
            continue;
          }
          try {
            const payload = { ...doc };
            if (id) {
              const existing = await this.db.findById(colSlug, id);
              if (existing) {
                delete (payload as { id?: unknown }).id;
                await this.db.update(colSlug, id, payload);
                result.documentsUpdated++;
                continue;
              }
            }
            await this.db.create(colSlug, payload);
            result.documentsCreated++;
          } catch (err) {
            result.errors.push(
              `${colSlug}/${id ?? 'new'}: ${err instanceof Error ? err.message : 'failed'}`,
            );
          }
        }
      }
    }

    if (!dryRun && !req.overrideAccess) {
      await this.recordAudit({
        action: 'restore_backup',
        resource: 'system',
        req,
        details: { ...result, errors: result.errors.length },
      });
    }

    return result;
  }

  private filterMenuItems(
    items: MenuItemNode[],
    location: MenuLocation,
    req: RequestContext,
    perms: UserPermissionsMap | null,
  ): MenuItemNode[] {
    const sorted = [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const result: MenuItemNode[] = [];

    for (const item of sorted) {
      const visibility = item.visibility ?? (location === 'admin' ? 'authenticated' : 'public');
      if (visibility === 'authenticated' && !req.user) continue;
      if (visibility === 'roles') {
        if (!req.user) continue;
        const allowedRoles = Array.isArray(item.roles) ? item.roles : [];
        if (req.user.role !== 'admin' && !allowedRoles.includes(req.user.role)) {
          continue;
        }
      }

      if (location === 'admin' && perms) {
        if (item.type === 'collection' && item.target) {
          if (!perms.collections[item.target]?.read) continue;
        } else if (item.type === 'global' && item.target) {
          if (!perms.globals[item.target]?.read) continue;
        } else if (item.type === 'system' && item.target && item.target !== '/') {
          const sysKey = SYSTEM_MENU_PERMISSION_MAP[item.target];
          if (sysKey && !perms.system[sysKey]) continue;
        }
      }

      if (item.type === 'group') {
        const filteredChildren = this.filterMenuItems(
          Array.isArray(item.children) ? item.children : [],
          location,
          req,
          perms,
        );
        if (filteredChildren.length === 0) continue;
        result.push({ ...item, children: filteredChildren });
      } else if (Array.isArray(item.children) && item.children.length > 0) {
        const filteredChildren = this.filterMenuItems(
          item.children,
          location,
          req,
          perms,
        );
        result.push({ ...item, children: filteredChildren });
      } else {
        result.push(item);
      }
    }

    return result;
  }

  async getAccessibleMenus(
    options: {
      location?: MenuLocation;
      slug?: string;
      req?: RequestContext;
    } = {},
  ): Promise<ResolvedMenu[]> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const conditions: WhereClause[] = [{ active: { equals: true } }];
    if (options.location) {
      conditions.push({ location: { equals: options.location } });
    }
    if (options.slug) {
      conditions.push({ slug: { equals: options.slug } });
    }

    const res = await this.db.find(
      'menus',
      normalizeFindQuery({
        where: conditions.length === 1 ? conditions[0] : { and: conditions },
        sort: 'name',
        limit: 50,
      }),
    );

    if (res.docs.length === 0) return [];
    const perms = req.user ? await this.getUserPermissions(req) : null;

    return res.docs.map((doc) => {
      const location: MenuLocation =
        doc.location === 'admin' ? 'admin' : 'frontend';
      const rawItems = Array.isArray(doc.items)
        ? (doc.items as MenuItemNode[])
        : [];
      return {
        id: doc.id,
        name: String(doc.name ?? ''),
        slug: String(doc.slug ?? ''),
        location,
        description:
          typeof doc.description === 'string' ? doc.description : undefined,
        items: this.filterMenuItems(rawItems, location, req, perms),
      };
    });
  }

  private async checkCanCollection(
    collection: CollectionConfig,
    op: 'read' | 'create' | 'update' | 'delete',
    req: RequestContext,
  ): Promise<boolean> {
    try {
      await this.resolveCollectionAccess(collection, op, req);
      return true;
    } catch {
      return false;
    }
  }

  private async checkCanGlobal(
    globalConfig: GlobalConfig,
    op: 'read' | 'update',
    req: RequestContext,
  ): Promise<boolean> {
    try {
      await this.resolveGlobalAccess(globalConfig, op, req);
      return true;
    } catch {
      return false;
    }
  }

  async getUserPermissions(req: RequestContext): Promise<UserPermissionsMap> {
    const collections: Record<string, CollectionPermissions> = {};
    for (const col of this.config.collections) {
      const [read, create, update, del] = await Promise.all([
        this.checkCanCollection(col, 'read', req),
        this.checkCanCollection(col, 'create', req),
        this.checkCanCollection(col, 'update', req),
        this.checkCanCollection(col, 'delete', req),
      ]);
      collections[col.slug] = { read, create, update, delete: del };
    }

    const globals: Record<string, GlobalPermissions> = {};
    for (const g of this.config.globals) {
      const [read, update] = await Promise.all([
        this.checkCanGlobal(g, 'read', req),
        this.checkCanGlobal(g, 'update', req),
      ]);
      globals[g.slug] = { read, update };
    }

    const system = {} as Record<SystemPermissionKey, boolean>;
    await Promise.all(
      SYSTEM_PERMISSION_KEYS.map(async (key) => {
        system[key] = await this.hasSystemPermission(req, key);
      }),
    );

    return { collections, globals, system };
  }

  private async populateDocuments<T extends BaseDocument>(
    collection: CollectionConfig,
    docs: T[],
    populate: string[] | boolean | undefined,
    req: RequestContext,
    locale?: string,
  ): Promise<T[]> {
    if (!populate || docs.length === 0) return docs;

    const requested =
      populate === true ? null : new Set(populate.filter(Boolean));
    if (requested && requested.size === 0) return docs;

    const targetFields = collection.fields.filter(
      (f): f is RelationField | MediaField =>
        (f.type === 'relation' || f.type === 'media') &&
        (!requested || requested.has(f.name)),
    );
    if (targetFields.length === 0) return docs;

    // Collect unique IDs grouped by target collection slug (batched, no N+1)
    const idsByTarget = new Map<string, Set<string>>();
    for (const f of targetFields) {
      const targetSlug = f.type === 'media' ? 'media' : f.relationTo;
      if (!this.config.collectionMap.has(targetSlug)) continue;
      let idSet = idsByTarget.get(targetSlug);
      if (!idSet) {
        idSet = new Set();
        idsByTarget.set(targetSlug, idSet);
      }
      for (const doc of docs) {
        const val = doc[f.name];
        if (typeof val === 'string' && val) {
          idSet.add(val);
        } else if (Array.isArray(val)) {
          for (const item of val) {
            if (typeof item === 'string' && item) {
              idSet.add(item);
            }
          }
        }
      }
    }

    const docsByTarget = new Map<string, Map<string, BaseDocument>>();
    await Promise.all(
      Array.from(idsByTarget.entries()).map(async ([targetSlug, idSet]) => {
        if (idSet.size === 0) return;
        const targetCol = this.config.collectionMap.get(targetSlug)!;
        let accessWhere: WhereClause | undefined;
        try {
          accessWhere = await this.resolveCollectionAccess(
            targetCol,
            'read',
            req,
          );
        } catch {
          return;
        }
        const ids = Array.from(idSet);
        const query = normalizeFindQuery({
          where: mergeWhereClauses(
            { id: { in: ids } },
            accessWhere,
            buildSoftDeleteWhere(targetCol, {}),
          ),
          limit: Math.min(100, Math.max(1, ids.length)),
          page: 1,
        });
        const res = await this.db.find(targetSlug, query);
        const map = new Map<string, BaseDocument>();
        for (const rawDoc of res.docs) {
          const processed = await runCollectionDataHooks(
            targetCol.hooks?.afterRead,
            rawDoc,
            {
              id: rawDoc.id,
              operation: 'read',
              req,
              collection: targetSlug,
            },
          );
          const localized = resolveLocalizedRead(
            targetCol.fields,
            processed,
            this.config.localization,
            locale,
          );
          map.set(rawDoc.id, localized as BaseDocument);
        }
        docsByTarget.set(targetSlug, map);
      }),
    );

    return docs.map((doc) => {
      const next: Record<string, unknown> = { ...doc };
      for (const f of targetFields) {
        const targetSlug = f.type === 'media' ? 'media' : f.relationTo;
        const lookup = docsByTarget.get(targetSlug);
        if (!lookup) continue;
        const val = next[f.name];
        if (typeof val === 'string') {
          const resolved = lookup.get(val);
          if (resolved) next[f.name] = resolved;
        } else if (Array.isArray(val)) {
          next[f.name] = val.map((item) =>
            typeof item === 'string' ? lookup.get(item) ?? item : item,
          );
        }
      }
      return next as T;
    });
  }

  private async sendWebhookHttp(
    webhook: BaseDocument,
    eventName: string,
    payload: Record<string, unknown>,
  ): Promise<{ ok: boolean; status: number | null; error?: string }> {
    const url = typeof webhook.url === 'string' ? webhook.url.trim() : '';
    if (!url) {
      return { ok: false, status: null, error: 'Webhook URL is empty' };
    }
    const fetchFn = this.config.webhookFetch ?? globalThis.fetch;
    const allowPrivate = this.config.allowPrivateWebhookUrls;
    let status: number | null = null;
    let errorMsg: string | undefined;
    let ok = false;

    try {
      const parsedUrl = validateWebhookUrl(url, { allowPrivate });
      if (!this.config.webhookFetch && !allowPrivate) {
        await assertPublicWebhookDns(parsedUrl.hostname);
      }

      const body = JSON.stringify(payload);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-RVCMS-Event': eventName,
      };
      if (typeof webhook.secret === 'string' && webhook.secret.length > 0) {
        headers['X-RVCMS-Signature'] = signWebhookPayload(body, webhook.secret);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetchFn(parsedUrl.toString(), {
          method: 'POST',
          headers,
          body,
          signal: controller.signal,
          redirect: 'error',
        });
        status = res.status;
        ok = res.ok;
        if (!res.ok) {
          errorMsg = `HTTP ${res.status}`;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      if (err instanceof ValidationError && err.issues.length > 0) {
        errorMsg = err.issues[0]?.message ?? err.message;
      } else {
        errorMsg = err instanceof Error ? err.message : 'Webhook request failed';
      }
    }

    try {
      await this.db.update('webhooks', webhook.id, {
        lastTriggeredAt: new Date().toISOString(),
        lastStatus: status,
        lastError: errorMsg ?? null,
      });
    } catch {
      // Ignore status update errors
    }

    return { ok, status, error: errorMsg };
  }

  private async dispatchDynamicWebhooks(
    event: DynamicWebhookEvent,
    target: 'collection' | 'global',
    slug: string,
    data: Record<string, unknown>,
    id?: string,
  ): Promise<void> {
    if (target === 'collection' && WEBHOOK_SKIP_COLLECTIONS.has(slug)) return;
    try {
      const activeHooks = await this.db.find(
        'webhooks',
        normalizeFindQuery({
          where: { active: { equals: true } },
          limit: 100,
        }),
      );
      if (activeHooks.docs.length === 0) return;

      const payload = {
        event,
        target,
        slug,
        ...(id ? { id } : {}),
        timestamp: new Date().toISOString(),
        data,
      };

      await Promise.all(
        activeHooks.docs.map(async (hook) => {
          const events = Array.isArray(hook.events)
            ? hook.events.map(String)
            : [];
          if (events.length > 0 && !events.includes(event)) return;

          if (target === 'collection') {
            const cols = Array.isArray(hook.collections)
              ? hook.collections.map(String)
              : [];
            if (cols.length > 0 && !cols.includes(slug)) return;
          }

          await this.sendWebhookHttp(hook, `${target}.${event}`, payload);
        }),
      );
    } catch {
      // Dynamic webhooks are best-effort and must never break writes.
    }
  }

  async testWebhook(
    id: string,
    options: OperationOptions = {},
  ): Promise<{ ok: boolean; status: number | null; error?: string }> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!(await this.hasSystemPermission(req, 'webhooks'))) {
      deny(req, 'Permission denied to test webhooks');
    }
    const hook = await this.db.findById('webhooks', id);
    if (!hook) {
      throw new NotFoundError(`Webhook "${id}" not found.`);
    }
    return this.sendWebhookHttp(hook, 'webhook.ping', {
      event: 'ping',
      target: 'webhook',
      slug: 'webhooks',
      id,
      timestamp: new Date().toISOString(),
      data: { message: 'Test delivery from rvcms' },
    });
  }

  async publishDueScheduled(
    options: { req?: RequestContext; now?: Date } = {},
  ): Promise<PublishScheduledResult> {
    const nowIso = (options.now ?? new Date()).toISOString();
    const effectiveReq: RequestContext = options.req
      ? { ...options.req, overrideAccess: true }
      : { user: null, overrideAccess: true };

    const published: Array<{ collection: string; id: string }> = [];
    for (const col of this.config.collections) {
      if (col.system || col.drafts === false) continue;
      const due = await this.find(
        col.slug,
        {
          where: {
            and: [
              { status: { equals: 'draft' } },
              { scheduledPublishAt: { exists: true } },
              { scheduledPublishAt: { lte: nowIso } },
            ],
          },
          limit: 100,
        },
        { req: effectiveReq },
      );

      for (const doc of due.docs) {
        await this.update(
          col.slug,
          doc.id,
          { status: 'published', scheduledPublishAt: null },
          { req: effectiveReq },
        );
        published.push({ collection: col.slug, id: doc.id });
        await this.recordAudit({
          action: 'publish',
          resource: col.slug,
          resourceId: doc.id,
          req: options.req,
          details: { scheduled: true },
        });
        await this.dispatchDynamicWebhooks(
          'publish',
          'collection',
          col.slug,
          doc,
          doc.id,
        );
      }
    }

    return { published };
  }

  async find<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    query: FindQuery = {},
    options: OperationOptions = {},
  ): Promise<PaginatedResult<T>> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'read',
      req,
    );
    const softDeleteWhere = buildSoftDeleteWhere(collection, {
      includeDeleted: query.includeDeleted ?? options.includeDeleted,
      onlyDeleted: query.onlyDeleted,
    });

    const normalized = normalizeFindQuery(
      {
        ...query,
        where: mergeWhereClauses(query.where, accessWhere, softDeleteWhere),
      },
      collection.admin?.defaultSort,
    );

    const result = await this.db.find<T>(collectionSlug, normalized);

    const docs: T[] = [];
    const locale = query.locale ?? options.locale;
    for (const doc of result.docs) {
      const processed = await runCollectionDataHooks(
        collection.hooks?.afterRead,
        doc,
        {
          id: doc.id,
          operation: 'read',
          req,
          collection: collectionSlug,
        },
      );
      const localized = resolveLocalizedRead(
        collection.fields,
        processed,
        this.config.localization,
        locale,
      );
      docs.push(localized as T);
    }

    const populate = query.populate ?? options.populate;
    const populatedDocs = await this.populateDocuments(
      collection,
      docs,
      populate,
      req,
      locale,
    );

    return {
      ...result,
      docs: populatedDocs,
    };
  }

  async findById<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    id: string,
    options: OperationOptions = {},
  ): Promise<T | null> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'read',
      req,
      { id },
    );

    const doc = await this.db.findById<T>(collectionSlug, id);
    if (!doc) return null;
    if (
      collection.softDelete &&
      !options.includeDeleted &&
      doc.deletedAt !== undefined &&
      doc.deletedAt !== null
    ) {
      return null;
    }

    if (accessWhere && !matchesWhere(doc, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    const processed = await runCollectionDataHooks(
      collection.hooks?.afterRead,
      doc,
      {
        id: doc.id,
        operation: 'read',
        req,
        collection: collectionSlug,
      },
    );

    const localized = resolveLocalizedRead(
      collection.fields,
      processed,
      this.config.localization,
      options.locale,
    );

    if (options.populate) {
      const [populated] = await this.populateDocuments(
        collection,
        [localized as T],
        options.populate,
        req,
        options.locale,
      );
      return populated ?? (localized as T);
    }

    return localized as T;
  }

  async create<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    input: Record<string, unknown>,
    options: OperationOptions = {},
  ): Promise<T> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveCollectionAccess(collection, 'create', req, {
      data: input,
    });

    const schemas = this.collectionSchemas.get(collectionSlug)!;

    let data = this.applyAutoSlugs(collection, { ...input });
    this.validateRootPreviewSlugs(collection, data);
    data = prepareLocalizedWrite(
      collection.fields,
      data,
      undefined,
      this.config.localization,
      options.locale,
    );
    data = await runCollectionDataHooks(collection.hooks?.beforeValidate, data, {
      operation: 'create',
      req,
      collection: collectionSlug,
    });

    let validated = validateWithSchema(schemas.create, data) as Record<
      string,
      unknown
    >;

    if (collection.timestamps !== false) {
      const now = new Date().toISOString();
      validated.createdAt = now;
      validated.updatedAt = now;
    }

    validated = await runCollectionDataHooks(
      collection.hooks?.beforeChange,
      validated,
      {
        operation: 'create',
        req,
        collection: collectionSlug,
      },
    );

    const created = await this.db.create<T>(collectionSlug, validated);

    const afterChangeDoc = await runCollectionDataHooks(
      collection.hooks?.afterChange,
      created,
      {
        id: created.id,
        operation: 'create',
        req,
        collection: collectionSlug,
      },
    );

    const afterReadDoc = await runCollectionDataHooks(
      collection.hooks?.afterRead,
      afterChangeDoc,
      {
        id: created.id,
        operation: 'read',
        req,
        collection: collectionSlug,
      },
    );

    await this.saveRevision(collection, created, 'create', req);

    if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.recordAudit({
        action: 'create',
        resource: collectionSlug,
        resourceId: created.id,
        req,
      });
    }

    if (!WEBHOOK_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.dispatchDynamicWebhooks(
        'create',
        'collection',
        collectionSlug,
        afterReadDoc,
        created.id,
      );
    }

    return resolveLocalizedRead(
      collection.fields,
      afterReadDoc,
      this.config.localization,
      options.locale,
    ) as T;
  }

  async update<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    id: string,
    input: Record<string, unknown>,
    options: OperationOptions = {},
  ): Promise<T> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'update',
      req,
      { id, data: input },
    );

    const existing = await this.db.findById<T>(collectionSlug, id);
    if (
      !existing ||
      (collection.softDelete &&
        existing.deletedAt !== undefined &&
        existing.deletedAt !== null)
    ) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    if (accessWhere && !matchesWhere(existing, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    const schemas = this.collectionSchemas.get(collectionSlug)!;

    let data = prepareLocalizedWrite(
      collection.fields,
      { ...input },
      existing,
      this.config.localization,
      options.locale,
    );
    this.validateRootPreviewSlugs(collection, data);
    data = await runCollectionDataHooks(
      collection.hooks?.beforeValidate,
      data,
      {
        id,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    let validated = validateWithSchema(schemas.update, data) as Record<
      string,
      unknown
    >;

    if (collection.timestamps !== false) {
      validated.updatedAt = new Date().toISOString();
    }

    validated = await runCollectionDataHooks(
      collection.hooks?.beforeChange,
      validated,
      {
        id,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    const updated = await this.db.update<T>(collectionSlug, id, validated);
    if (!updated) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    const afterChangeDoc = await runCollectionDataHooks(
      collection.hooks?.afterChange,
      updated,
      {
        id,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    const afterReadDoc = await runCollectionDataHooks(
      collection.hooks?.afterRead,
      afterChangeDoc,
      {
        id,
        originalDoc: existing,
        operation: 'read',
        req,
        collection: collectionSlug,
      },
    );

    const updateReason =
      existing.status !== 'published' && updated.status === 'published'
        ? 'publish'
        : 'update';
    await this.saveRevision(collection, updated, updateReason, req);

    if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.recordAudit({
        action: updateReason,
        resource: collectionSlug,
        resourceId: id,
        req,
      });
    }

    if (!WEBHOOK_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.dispatchDynamicWebhooks(
        updateReason,
        'collection',
        collectionSlug,
        afterReadDoc,
        id,
      );
    }

    return resolveLocalizedRead(
      collection.fields,
      afterReadDoc,
      this.config.localization,
      options.locale,
    ) as T;
  }

  async delete(
    collectionSlug: string,
    id: string,
    options: OperationOptions = {},
  ): Promise<boolean> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'delete',
      req,
      { id },
    );

    const existing = await this.db.findById(collectionSlug, id);
    if (!existing) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    if (accessWhere && !matchesWhere(existing, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    if (collection.softDelete && !options.force) {
      if (existing.deletedAt !== undefined && existing.deletedAt !== null) {
        throw new NotFoundError(
          `Document "${id}" in collection "${collectionSlug}" not found.`,
        );
      }

      await runCollectionVoidHooks(collection.hooks?.beforeDelete, existing, {
        id,
        originalDoc: existing,
        operation: 'delete',
        req,
        collection: collectionSlug,
      });

      const now = new Date().toISOString();
      await this.db.update(collectionSlug, id, {
        deletedAt: now,
        ...(collection.timestamps !== false ? { updatedAt: now } : {}),
      });

      await runCollectionVoidHooks(collection.hooks?.afterDelete, existing, {
        id,
        originalDoc: existing,
        operation: 'delete',
        req,
        collection: collectionSlug,
      });

      if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
        await this.recordAudit({
          action: 'delete',
          resource: collectionSlug,
          resourceId: id,
          req,
          details: { softDelete: true },
        });
      }

      if (!WEBHOOK_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
        await this.dispatchDynamicWebhooks(
          'delete',
          'collection',
          collectionSlug,
          existing,
          id,
        );
      }

      return true;
    }

    await runCollectionVoidHooks(collection.hooks?.beforeDelete, existing, {
      id,
      originalDoc: existing,
      operation: 'delete',
      req,
      collection: collectionSlug,
    });

    const deleted = await this.db.delete(collectionSlug, id);

    if (deleted) {
      await runCollectionVoidHooks(collection.hooks?.afterDelete, existing, {
        id,
        originalDoc: existing,
        operation: 'delete',
        req,
        collection: collectionSlug,
      });
      if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
        await this.recordAudit({
          action: 'delete',
          resource: collectionSlug,
          resourceId: id,
          req,
          details: { permanent: true },
        });
      }
      if (!WEBHOOK_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
        await this.dispatchDynamicWebhooks(
          'delete',
          'collection',
          collectionSlug,
          existing,
          id,
        );
      }
    }

    return deleted;
  }

  async restore<T extends BaseDocument = BaseDocument>(
    collectionSlug: string,
    id: string,
    options: OperationOptions = {},
  ): Promise<T> {
    const collection = this.getCollection(collectionSlug);
    if (!collection.softDelete) {
      throw new ValidationError([
        {
          path: 'collection',
          message: `Collection "${collectionSlug}" does not have softDelete enabled.`,
        },
      ]);
    }

    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'update',
      req,
      { id },
    );

    const existing = await this.db.findById<T>(collectionSlug, id);
    if (!existing) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    if (accessWhere && !matchesWhere(existing, accessWhere)) {
      throw new ForbiddenError('Access denied for this document');
    }

    const updated = await this.db.update<T>(collectionSlug, id, {
      deletedAt: null,
      ...(collection.timestamps !== false
        ? { updatedAt: new Date().toISOString() }
        : {}),
    });
    if (!updated) {
      throw new NotFoundError(
        `Document "${id}" in collection "${collectionSlug}" not found.`,
      );
    }

    const afterChangeDoc = await runCollectionDataHooks(
      collection.hooks?.afterChange,
      updated,
      {
        id,
        originalDoc: existing,
        operation: 'update',
        req,
        collection: collectionSlug,
      },
    );

    const afterReadDoc = await runCollectionDataHooks(
      collection.hooks?.afterRead,
      afterChangeDoc,
      {
        id,
        originalDoc: existing,
        operation: 'read',
        req,
        collection: collectionSlug,
      },
    );

    await this.saveRevision(collection, updated, 'restore', req);

    if (!AUDIT_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.recordAudit({
        action: 'restore',
        resource: collectionSlug,
        resourceId: id,
        req,
      });
    }

    if (!WEBHOOK_SKIP_COLLECTIONS.has(collectionSlug) && !req.overrideAccess) {
      await this.dispatchDynamicWebhooks(
        'restore',
        'collection',
        collectionSlug,
        afterReadDoc,
        id,
      );
    }

    return resolveLocalizedRead(
      collection.fields,
      afterReadDoc,
      this.config.localization,
      options.locale,
    ) as T;
  }

  async count(
    collectionSlug: string,
    where?: WhereClause,
    options: OperationOptions = {},
  ): Promise<number> {
    const collection = this.getCollection(collectionSlug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    const accessWhere = await this.resolveCollectionAccess(
      collection,
      'read',
      req,
    );
    const softDeleteWhere = buildSoftDeleteWhere(collection, {
      includeDeleted: options.includeDeleted,
    });
    return this.db.count(
      collectionSlug,
      mergeWhereClauses(where, accessWhere, softDeleteWhere),
    );
  }

  async getGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
    options: OperationOptions = {},
  ): Promise<T> {
    const globalConfig = this.getGlobalConfig(slug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveGlobalAccess(globalConfig, 'read', req);

    const existing = (await this.db.getGlobal<T>(slug)) ?? ({} as T);
    const processed = await runGlobalDataHooks(
      globalConfig.hooks?.afterRead,
      existing,
      {
        operation: 'read',
        req,
        global: slug,
      },
    );
    return resolveLocalizedRead(
      globalConfig.fields,
      processed,
      this.config.localization,
      options.locale,
    ) as T;
  }

  async updateGlobal<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(
    slug: string,
    input: Record<string, unknown>,
    options: OperationOptions = {},
  ): Promise<T> {
    const globalConfig = this.getGlobalConfig(slug);
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    await this.resolveGlobalAccess(globalConfig, 'update', req, { data: input });

    const existing = (await this.db.getGlobal(slug)) ?? {};
    const schema = this.globalSchemas.get(slug)!;

    let data = prepareLocalizedWrite(
      globalConfig.fields,
      { ...input },
      existing,
      this.config.localization,
      options.locale,
    );
    data = await runGlobalDataHooks(
      globalConfig.hooks?.beforeValidate,
      data,
      {
        originalDoc: existing,
        operation: 'update',
        req,
        global: slug,
      },
    );

    let validated = validateWithSchema(schema, data) as Record<string, unknown>;

    validated = await runGlobalDataHooks(
      globalConfig.hooks?.beforeChange,
      validated,
      {
        originalDoc: existing,
        operation: 'update',
        req,
        global: slug,
      },
    );

    const updated = await this.db.updateGlobal<T>(slug, validated);

    const afterChangeDoc = await runGlobalDataHooks(
      globalConfig.hooks?.afterChange,
      updated,
      {
        originalDoc: existing,
        operation: 'update',
        req,
        global: slug,
      },
    );

    const afterReadDoc = await runGlobalDataHooks(
      globalConfig.hooks?.afterRead,
      afterChangeDoc,
      {
        originalDoc: existing,
        operation: 'read',
        req,
        global: slug,
      },
    );

    if (!req.overrideAccess) {
      await this.recordAudit({
        action: 'global_update',
        resource: slug,
        req,
      });
      await this.dispatchDynamicWebhooks(
        'global_update',
        'global',
        slug,
        afterReadDoc,
      );
    }

    return resolveLocalizedRead(
      globalConfig.fields,
      afterReadDoc,
      this.config.localization,
      options.locale,
    ) as T;
  }

  async recordAnalyticsEvent(
    input: AnalyticsTrackInput,
  ): Promise<{ recorded: boolean }> {
    const rawPath = typeof input.path === 'string' ? input.path.trim() : '';
    if (!rawPath) return { recorded: false };

    const stripped = rawPath.split('#')[0]?.split('?')[0] ?? '';
    const normalizedPath = (
      stripped.startsWith('/') ? stripped : `/${stripped}`
    ).slice(0, 240);

    if (
      normalizedPath === '/admin' ||
      normalizedPath.startsWith('/admin/') ||
      normalizedPath === '/api' ||
      normalizedPath.startsWith('/api/') ||
      normalizedPath.startsWith('/_next/')
    ) {
      return { recorded: false };
    }

    let referrer = 'direct';
    if (typeof input.referrer === 'string' && input.referrer.trim()) {
      const refRaw = input.referrer.trim();
      try {
        const refUrl = new URL(refRaw);
        const refHost = refUrl.hostname.toLowerCase();
        const selfHost =
          typeof input.host === 'string' ? input.host.trim().toLowerCase() : '';
        if (refHost && (!selfHost || refHost !== selfHost)) {
          referrer = refHost.slice(0, 120);
        }
      } catch {
        const cleanRef = refRaw.toLowerCase().replace(/^www\./, '');
        if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanRef)) {
          referrer = cleanRef.slice(0, 120);
        }
      }
    }

    const rawDevice =
      typeof input.device === 'string' ? input.device.trim().toLowerCase() : '';
    let device: 'desktop' | 'mobile' | 'tablet' = 'desktop';
    if (
      rawDevice === 'mobile' ||
      rawDevice === 'tablet' ||
      rawDevice === 'desktop'
    ) {
      device = rawDevice;
    } else if (typeof input.userAgent === 'string' && input.userAgent) {
      const ua = input.userAgent.toLowerCase();
      if (/ipad|tablet|playbook|silk/.test(ua)) {
        device = 'tablet';
      } else if (/mobi|android|iphone|ipod|blackberry|iemobile/.test(ua)) {
        device = 'mobile';
      }
    }

    const rawLocale =
      typeof input.locale === 'string' ? input.locale.trim().toLowerCase() : '';
    const locale = /^[a-z]{2}(-[a-z0-9]{2,4})?$/.test(rawLocale)
      ? rawLocale
      : 'default';

    const eventType =
      input.eventType === 'form_submit' ? 'form_submit' : 'pageview';
    const parsedTs =
      typeof input.timestamp === 'string' && !Number.isNaN(Date.parse(input.timestamp))
        ? new Date(input.timestamp)
        : new Date();
    const iso = parsedTs.toISOString();
    const day = iso.slice(0, 10);

    await this.db.create('analytics_events', {
      path: normalizedPath,
      locale,
      referrer,
      device,
      eventType,
      day,
      createdAt: iso,
      updatedAt: iso,
    });

    return { recorded: true };
  }

  async getAnalyticsSummary(options: {
    days?: number;
    req?: RequestContext;
  } = {}): Promise<AnalyticsSummary> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.user && !req.overrideAccess) {
      throw new UnauthorizedError('Authentication is required to view analytics');
    }

    const requested = Number(options.days ?? 14);
    const days = Number.isFinite(requested)
      ? Math.max(1, Math.min(90, Math.round(requested)))
      : 14;

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const dayKeys: string[] = [];
    const dailyMap = new Map<string, AnalyticsDayPoint>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      dayKeys.push(key);
      dailyMap.set(key, { day: key, pageviews: 0, formSubmits: 0 });
    }

    const res = await this.db.find(
      'analytics_events',
      normalizeFindQuery({ sort: '-createdAt', page: 1, limit: 5000 }),
    );

    const pageCounts = new Map<string, number>();
    const refCounts = new Map<string, number>();
    const localeCounts = new Map<string, number>();
    const deviceCounts = new Map<string, number>();
    let totalPageviews = 0;
    let totalFormSubmits = 0;

    for (const row of res.docs) {
      const dayKey =
        typeof row.day === 'string' && row.day
          ? row.day
          : String(row.createdAt ?? '').slice(0, 10);
      const bucket = dailyMap.get(dayKey);
      if (!bucket) continue;

      const evType = row.eventType === 'form_submit' ? 'form_submit' : 'pageview';
      if (evType === 'form_submit') {
        bucket.formSubmits += 1;
        totalFormSubmits += 1;
        continue;
      }

      bucket.pageviews += 1;
      totalPageviews += 1;

      const p = typeof row.path === 'string' && row.path ? row.path : '/';
      pageCounts.set(p, (pageCounts.get(p) ?? 0) + 1);

      const ref =
        typeof row.referrer === 'string' && row.referrer
          ? row.referrer
          : 'direct';
      refCounts.set(ref, (refCounts.get(ref) ?? 0) + 1);

      const loc =
        typeof row.locale === 'string' && row.locale ? row.locale : 'default';
      localeCounts.set(loc, (localeCounts.get(loc) ?? 0) + 1);

      const dev =
        typeof row.device === 'string' && row.device ? row.device : 'desktop';
      deviceCounts.set(dev, (deviceCounts.get(dev) ?? 0) + 1);
    }

    const toSortedList = (map: Map<string, number>, max: number) =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, max);

    return {
      days,
      totalPageviews,
      totalFormSubmits,
      uniquePaths: pageCounts.size,
      conversionRate:
        totalPageviews > 0
          ? Number(((totalFormSubmits / totalPageviews) * 100).toFixed(1))
          : 0,
      daily: dayKeys.map((k) => dailyMap.get(k)!),
      topPages: toSortedList(pageCounts, 8).map(([path, views]) => ({
        path,
        views,
      })),
      topReferrers: toSortedList(refCounts, 6).map(([referrer, views]) => ({
        referrer,
        views,
      })),
      locales: toSortedList(localeCounts, 10).map(([locale, views]) => ({
        locale,
        views,
      })),
      devices: toSortedList(deviceCounts, 5).map(([device, views]) => ({
        device,
        views,
      })),
    };
  }

  async findMediaUsages(
    mediaId: string,
    options: OperationOptions = {},
  ): Promise<MediaUsageRef[]> {
    const req = options.req ?? DEFAULT_REQ_CONTEXT;
    if (!req.overrideAccess && !(await this.hasSystemPermission(req, 'media'))) {
      deny(req, 'Permission denied to inspect media usages');
    }

    const mediaDoc = await this.db.findById('media', mediaId);
    if (!mediaDoc) {
      throw new NotFoundError(`Media "${mediaId}" not found.`);
    }

    const mediaUrl =
      typeof mediaDoc.url === 'string' && mediaDoc.url.trim()
        ? mediaDoc.url.trim()
        : '';
    const needles = [mediaId, ...(mediaUrl ? [mediaUrl] : [])];
    const usages: MediaUsageRef[] = [];
    const seen = new Set<string>();

    const extractTitle = (
      doc: Record<string, unknown>,
      useAsTitle?: string,
      fallback?: string,
    ): string => {
      const candidate =
        (useAsTitle ? doc[useAsTitle] : undefined) ??
        doc.title ??
        doc.name ??
        doc.slug ??
        fallback;
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        const firstStr = Object.values(candidate).find(
          (v) => typeof v === 'string' && v.trim(),
        );
        if (firstStr) return String(firstStr);
      }
      return typeof candidate === 'string' && candidate.trim()
        ? candidate.trim()
        : String(fallback ?? '');
    };

    const matchesNeedles = (obj: Record<string, unknown>): boolean => {
      const copy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'id' || k === 'createdAt' || k === 'updatedAt') continue;
        copy[k] = v;
      }
      let serialized = '';
      try {
        serialized = JSON.stringify(copy);
      } catch {
        return false;
      }
      return needles.some((needle) => serialized.includes(needle));
    };

    for (const col of this.config.collections) {
      if (col.system || SYSTEM_COLLECTION_SLUGS.has(col.slug)) continue;
      const res = await this.db
        .find(
          col.slug,
          normalizeFindQuery({ page: 1, limit: 500, sort: '-updatedAt' }),
        )
        .catch(() => null);
      if (!res) continue;
      for (const doc of res.docs) {
        if (doc.deletedAt) continue;
        if (matchesNeedles(doc)) {
          const key = `collection:${col.slug}:${doc.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          usages.push({
            kind: 'collection',
            slug: col.slug,
            id: doc.id,
            title: extractTitle(doc, col.admin?.useAsTitle, doc.id),
          });
        }
      }
    }

    for (const g of this.config.globals) {
      if (g.slug === ADMIN_SETTINGS_GLOBAL_KEY) continue;
      const data = await this.db.getGlobal(g.slug).catch(() => null);
      if (!data) continue;
      if (matchesNeedles(data)) {
        const key = `global:${g.slug}`;
        if (seen.has(key)) continue;
        seen.add(key);
        usages.push({
          kind: 'global',
          slug: g.slug,
          title: g.label ?? g.slug,
        });
      }
    }

    return usages;
  }
}

export interface MediaUsageRef {
  kind: 'collection' | 'global';
  slug: string;
  id?: string;
  title: string;
}

export interface AnalyticsTrackInput {
  path: string;
  locale?: string | null;
  referrer?: string | null;
  device?: 'desktop' | 'mobile' | 'tablet' | string | null;
  userAgent?: string | null;
  eventType?: 'pageview' | 'form_submit';
  host?: string | null;
  timestamp?: string;
}

export interface AnalyticsDayPoint {
  day: string;
  pageviews: number;
  formSubmits: number;
}

export interface AnalyticsSummary {
  days: number;
  totalPageviews: number;
  totalFormSubmits: number;
  uniquePaths: number;
  conversionRate: number;
  daily: AnalyticsDayPoint[];
  topPages: Array<{ path: string; views: number }>;
  topReferrers: Array<{ referrer: string; views: number }>;
  locales: Array<{ locale: string; views: number }>;
  devices: Array<{ device: string; views: number }>;
}

export function createRVCMS(config: RVCMSConfig): RVCMS {
  return new RVCMS(config);
}
