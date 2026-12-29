import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  createRVCMS,
  generateTypesFromSchema,
  resolveConfig,
  type RequestContext,
} from '@rvcms/core';
import { loadRVCMSConfig } from './loader.js';

const INTERNAL_ADMIN_CTX: RequestContext = {
  user: { id: 'cli-seed', email: 'seed@rvcms.local', role: 'admin' },
  overrideAccess: true,
};

export interface GenerateTypesCommandOptions {
  configPath?: string;
  outPath?: string;
  cwd?: string;
  includeSystemCollections?: boolean;
}

export interface SchemaCheckCommandOptions {
  configPath?: string;
  cwd?: string;
}

export interface DbSyncCommandOptions {
  configPath?: string;
  cwd?: string;
}

export interface SeedCommandOptions {
  configPath?: string;
  cwd?: string;
  adminEmail?: string;
  adminPassword?: string;
  adminName?: string;
}

export interface SeedCommandResult {
  configPath: string;
  dialect: string;
  rolesCount: number;
  menusCreated: string[];
  adminCreated: boolean;
  sampleDocsCreated: number;
}

export interface InitCommandOptions {
  dir?: string;
  cwd?: string;
  force?: boolean;
}

export interface InitCommandResult {
  targetDir: string;
  created: string[];
  skipped: string[];
}

export interface SchemaCheckSummary {
  configPath: string;
  collections: string[];
  systemCollections: string[];
  globals: string[];
  dbDialect: string;
  storageProvider: string | null;
  themePresets: string[];
}

export async function runGenerateTypes(
  options: GenerateTypesCommandOptions = {},
): Promise<{ outPath: string; content: string; configPath: string }> {
  const cwd = options.cwd ?? process.cwd();
  const { config, configPath } = await loadRVCMSConfig(options.configPath, cwd);
  const resolved = resolveConfig(config);
  const outPath = resolve(cwd, options.outPath ?? 'rvcms-types.generated.ts');

  const content = generateTypesFromSchema(resolved, {
    includeSystemCollections: options.includeSystemCollections,
  });
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, content, 'utf8');

  return { outPath, content, configPath };
}

export async function runSchemaCheck(
  options: SchemaCheckCommandOptions = {},
): Promise<SchemaCheckSummary> {
  const cwd = options.cwd ?? process.cwd();
  const { config, configPath } = await loadRVCMSConfig(options.configPath, cwd);
  const resolved = resolveConfig(config);

  return {
    configPath,
    collections: resolved.collections
      .filter((c) => !c.system)
      .map((c) => c.slug),
    systemCollections: resolved.collections
      .filter((c) => c.system)
      .map((c) => c.slug),
    globals: resolved.globals.map((g) => g.slug),
    dbDialect: resolved.db.dialect,
    storageProvider: resolved.storage?.provider ?? null,
    themePresets: Object.keys(resolved.admin.theme.presets),
  };
}

export async function runDbSync(
  options: DbSyncCommandOptions = {},
): Promise<{ configPath: string; collectionsSynced: number; globalsSynced: number; dialect: string }> {
  const cwd = options.cwd ?? process.cwd();
  const { config, configPath } = await loadRVCMSConfig(options.configPath, cwd);
  const resolved = resolveConfig(config);

  await resolved.db.init(resolved);
  await resolved.db.connect();
  try {
    await resolved.db.syncSchema(resolved);
  } finally {
    await resolved.db.disconnect();
  }

  return {
    configPath,
    collectionsSynced: resolved.collections.length,
    globalsSynced: resolved.globals.length,
    dialect: resolved.db.dialect,
  };
}

function localizeIfNeeded(
  hasLocalization: boolean,
  defaultLocale: string,
  enVal: unknown,
  idVal?: unknown,
): unknown {
  if (!hasLocalization) return enVal;
  const map: Record<string, unknown> = { [defaultLocale]: enVal };
  if (idVal !== undefined && defaultLocale !== 'id') {
    map.id = idVal;
  }
  return map;
}

export async function runSeed(
  options: SeedCommandOptions = {},
): Promise<SeedCommandResult> {
  const cwd = options.cwd ?? process.cwd();
  const { config, configPath } = await loadRVCMSConfig(options.configPath, cwd);
  const cms = createRVCMS(config);
  await cms.init();

  let adminCreated = false;
  let sampleDocsCreated = 0;

  try {
    // 1. Built-in roles (idempotent)
    const roles = await cms.ensureDefaultRoles();

    // 2. Default dynamic menus (idempotent)
    const menuRes = await cms.seedDefaultMenus({ req: INTERNAL_ADMIN_CTX });

    // 3. Optional initial admin (only when explicitly passed & no users exist)
    if (options.adminEmail && options.adminPassword) {
      const hasUsers = await cms.auth.hasUsers();
      if (!hasUsers) {
        await cms.auth.setupFirstAdmin({
          email: options.adminEmail,
          password: options.adminPassword,
          name: options.adminName ?? 'Admin',
        });
        adminCreated = true;
      }
    }

    const hasLocalization = Boolean(cms.config.localization);
    const defaultLocale = cms.config.localization?.defaultLocale ?? 'en';
    const writeOpts = hasLocalization
      ? { req: INTERNAL_ADMIN_CTX, locale: 'all' }
      : { req: INTERNAL_ADMIN_CTX };

    // 4. Sample categories & welcome post (only when empty)
    let categoryId: string | undefined;
    const catCol = cms.config.collectionMap.get('categories');
    if (catCol) {
      const existingCats = await cms.db.count('categories');
      if (existingCats === 0) {
        const isNameLocalized = Boolean(
          catCol.fields.find((f) => f.name === 'name')?.localized,
        );
        const cat = await cms.create(
          'categories',
          {
            name: isNameLocalized
              ? localizeIfNeeded(hasLocalization, defaultLocale, 'Guides', 'Panduan')
              : 'Guides',
            slug: 'guides',
            description: 'Tutorials, release notes, and getting started articles.',
          },
          writeOpts,
        );
        categoryId = cat.id;
        sampleDocsCreated++;
      }
    }

    const postCol = cms.config.collectionMap.get('posts');
    if (postCol) {
      const existingPosts = await cms.db.count('posts');
      if (existingPosts === 0) {
        const isTitleLoc = Boolean(
          postCol.fields.find((f) => f.name === 'title')?.localized,
        );
        const isExcerptLoc = Boolean(
          postCol.fields.find((f) => f.name === 'excerpt')?.localized,
        );
        const isContentLoc = Boolean(
          postCol.fields.find((f) => f.name === 'content')?.localized,
        );

        const enContent = {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Welcome to rvcms' }],
            },
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Your database-agnostic, S3-ready Next.js headless CMS is ready. Open /admin to manage content, themes, dynamic roles, menus, and webhooks.',
                },
              ],
            },
          ],
        };
        const idContent = {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Selamat datang di rvcms' }],
            },
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Headless CMS Next.js yang database-agnostic dan siap S3 sudah aktif. Buka /admin untuk mengelola konten, tema, role dinamis, menu, dan webhook.',
                },
              ],
            },
          ],
        };

        await cms.create(
          'posts',
          {
            title: isTitleLoc
              ? localizeIfNeeded(
                  hasLocalization,
                  defaultLocale,
                  'Welcome to rvcms',
                  'Selamat Datang di rvcms',
                )
              : 'Welcome to rvcms',
            slug: 'welcome-to-rvcms',
            status: 'published',
            featured: true,
            publishedAt: new Date().toISOString(),
            ...(categoryId ? { category: categoryId } : {}),
            excerpt: isExcerptLoc
              ? localizeIfNeeded(
                  hasLocalization,
                  defaultLocale,
                  'A quick tour of your code-first, multi-theme headless CMS.',
                  'Pengenalan singkat headless CMS multi-tema berbasis Next.js.',
                )
              : 'A quick tour of your code-first, multi-theme headless CMS.',
            content: isContentLoc
              ? localizeIfNeeded(hasLocalization, defaultLocale, enContent, idContent)
              : enContent,
          },
          writeOpts,
        );
        sampleDocsCreated++;
      }
    }

    return {
      configPath,
      dialect: cms.db.dialect,
      rolesCount: roles.length,
      menusCreated: menuRes.created,
      adminCreated,
      sampleDocsCreated,
    };
  } finally {
    await cms.close();
  }
}

const INIT_TEMPLATES: Record<string, string> = {
  'src/cms/rvcms.config.ts': `import {
  consoleEmailAdapter,
  field,
  type RVCMSConfig,
} from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';
import { createLocalCMS, createRevalidateHooks } from '@rvcms/next';
import { localStorageAdapter } from '@rvcms/storage-local';

export function buildConfig(): RVCMSConfig {
  return {
    db: sqliteAdapter({ url: process.env.SQLITE_URL ?? 'file:./rvcms.db' }),
    storage: localStorageAdapter({
      directory: './uploads',
      publicUrlBase: '/api/cms/media/file',
    }),
    email: consoleEmailAdapter({
      defaultFrom: process.env.SMTP_FROM ?? 'rvcms <noreply@rvcms.local>',
    }),
    collections: [
      {
        slug: 'posts',
        label: 'Post',
        pluralLabel: 'Posts',
        drafts: true,
        softDelete: true,
        versions: { maxPerDoc: 25 },
        admin: {
          listColumns: ['title', 'slug', 'updatedAt'],
          useAsTitle: 'title',
          previewPath: '/posts/:slug',
          defaultSort: '-createdAt',
        },
        access: {
          read: ({ req }) =>
            req.user ? true : { status: { equals: 'published' } },
          create: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          update: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          delete: ({ req }) => req.user?.role === 'admin',
        },
        hooks: createRevalidateHooks({
          paths: ['/'],
          tags: ['posts'],
          onlyPublished: true,
        }),
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.textarea('excerpt', { rows: 3 }),
          field.richtext('content', { format: 'tiptap-json' }),
          field.media('coverImage', { admin: { position: 'sidebar' } }),
        ],
      },
    ],
  };
}

export const getCMS = createLocalCMS(buildConfig);
`,
  'src/app/api/cms/[...slug]/route.ts': `import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS);
`,
  'src/app/(rvcms)/admin/layout.tsx': `import '@rvcms/next/admin.css';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AntdRegistry>{children}</AntdRegistry>;
}
`,
  'src/app/(rvcms)/admin/[[...segments]]/page.tsx': `import { RVCMSAdminApp } from '@rvcms/next/admin';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cms = await getCMS();
  const initialTheme = await cms.getActiveTheme();

  return (
    <RVCMSAdminApp
      apiBasePath="/api/cms"
      basePath="/admin"
      initialTheme={initialTheme}
    />
  );
}
`,
  '.env.example': `# Database (defaults to SQLite local file)
SQLITE_URL=file:./rvcms.db
# DATABASE_URL=postgres://postgres:postgres@localhost:5432/rvcms

# S3 / Cloudflare R2 / MinIO (optional)
# S3_BUCKET=my-rvcms-media
# S3_REGION=us-east-1
# S3_ENDPOINT=http://localhost:9000
# S3_ACCESS_KEY_ID=
# S3_SECRET_ACCESS_KEY=
# S3_PUBLIC_URL=https://cdn.example.com
# R2_ACCOUNT_ID=

# SMTP Email (optional)
# SMTP_HOST=smtp.example.com
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_USER=
# SMTP_PASS=
# SMTP_FROM="rvcms <noreply@example.com>"
`,
};

export async function runInit(
  options: InitCommandOptions = {},
): Promise<InitCommandResult> {
  const cwd = options.cwd ?? process.cwd();
  const targetDir = resolve(cwd, options.dir ?? '.');
  const created: string[] = [];
  const skipped: string[] = [];

  for (const [relPath, content] of Object.entries(INIT_TEMPLATES)) {
    const absPath = resolve(targetDir, relPath);
    if (existsSync(absPath) && !options.force) {
      skipped.push(relPath);
      continue;
    }
    await mkdir(dirname(absPath), { recursive: true });
    await writeFile(absPath, content, 'utf8');
    created.push(relPath);
  }

  return { targetDir, created, skipped };
}
