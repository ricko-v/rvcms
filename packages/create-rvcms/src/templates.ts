import type { ResolvedScaffoldOptions } from './types.js';

export function sanitizePackageName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '');
  return cleaned || 'my-rvcms-app';
}

function buildPackageJson(opts: ResolvedScaffoldOptions): string {
  const dependencies: Record<string, string> = {
    '@ant-design/cssinjs': '^2.2.0',
    '@ant-design/icons': '^6.3.4',
    '@ant-design/nextjs-registry': '^1.3.0',
    '@rvcms/client': '^0.1.0',
    '@rvcms/core': '^0.4.0',
    '@rvcms/next': '^0.4.0',
    '@tiptap/extension-image': '^3.35.3',
    '@tiptap/react': '^3.35.3',
    '@tiptap/starter-kit': '^3.35.3',
    antd: '^6.0.0',
    next: '^16.0.0',
    react: '^19.0.0',
    'react-dom': '^19.0.0',
  };

  if (opts.db === 'postgres') {
    dependencies['@rvcms/db-postgres'] = '^0.1.0';
  } else if (opts.db === 'mysql') {
    dependencies['@rvcms/db-mysql'] = '^0.1.0';
  } else {
    dependencies['@rvcms/db-sqlite'] = '^0.1.0';
  }

  if (opts.storage === 's3') {
    dependencies['@rvcms/storage-s3'] = '^0.1.0';
  } else {
    dependencies['@rvcms/storage-local'] = '^0.1.0';
  }

  if (opts.email === 'smtp') {
    dependencies['@rvcms/email-smtp'] = '^0.1.0';
  }

  const sortedDeps = Object.fromEntries(
    Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b)),
  );

  const pkg = {
    name: sanitizePackageName(opts.projectName),
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'next dev',
      build: 'next build',
      start: 'next start',
      typecheck: 'tsc --noEmit',
      'cms:check': 'rvcms schema:check --config src/cms/rvcms.config.ts',
      'cms:types':
        'rvcms generate:types --config src/cms/rvcms.config.ts --out src/cms/rvcms-types.generated.ts',
      'cms:sync': 'rvcms db:sync --config src/cms/rvcms.config.ts',
      'cms:seed': 'rvcms seed --config src/cms/rvcms.config.ts',
    },
    dependencies: sortedDeps,
    devDependencies: {
      '@rvcms/cli': '^0.1.1',
      '@types/node': '^22.0.0',
      '@types/react': '^19.0.0',
      '@types/react-dom': '^19.0.0',
      typescript: '^5.8.0',
    },
  };

  return `${JSON.stringify(pkg, null, 2)}\n`;
}

function buildEnvExample(opts: ResolvedScaffoldOptions): string {
  const lines = ['# rvcms environment variables'];

  if (opts.db === 'postgres') {
    lines.push(
      '',
      '# PostgreSQL Database',
      'DATABASE_URL=postgres://postgres:postgres@localhost:5432/rvcms',
    );
  } else if (opts.db === 'mysql') {
    lines.push(
      '',
      '# MySQL / MariaDB Database',
      'DATABASE_URL=mysql://root:root@localhost:3306/rvcms',
    );
  } else {
    lines.push(
      '',
      '# SQLite / LibSQL Database',
      'SQLITE_URL=file:./rvcms.db',
      '# SQLITE_AUTH_TOKEN=',
    );
  }

  if (opts.storage === 's3') {
    lines.push(
      '',
      '# S3-Compatible Storage (AWS S3, Cloudflare R2, MinIO)',
      'S3_BUCKET=my-rvcms-media',
      'S3_REGION=us-east-1',
      '# S3_ENDPOINT=http://localhost:9000',
      'S3_ACCESS_KEY_ID=',
      'S3_SECRET_ACCESS_KEY=',
      '# S3_PUBLIC_URL=https://cdn.example.com',
    );
  } else {
    lines.push('', '# Local Storage', 'UPLOAD_DIR=./uploads');
  }

  if (opts.email === 'smtp') {
    lines.push(
      '',
      '# SMTP Email (optional, falls back to console adapter if SMTP_HOST is unset)',
      'SMTP_HOST=smtp.example.com',
      'SMTP_PORT=587',
      'SMTP_SECURE=false',
      'SMTP_USER=',
      'SMTP_PASS=',
      'SMTP_FROM="rvcms <noreply@example.com>"',
    );
  } else {
    lines.push('', '# Email', 'SMTP_FROM="rvcms <noreply@rvcms.local>"');
  }

  lines.push(
    '',
    '# AI Content Assistant Plugin (optional — set one key to enable AI Assist in Editor)',
    '# GEMINI_API_KEY=',
    '# OPENAI_API_KEY=',
    '# RVCMS_AI_MODEL=gemini-2.5-flash',
    '# RVCMS_AI_BASE_URL=https://api.openai.com/v1',
  );
  lines.push('');
  return lines.join('\n');
}

function buildRvcmsConfig(opts: ResolvedScaffoldOptions): string {
  const coreImports =
    opts.template === 'minimal'
      ? `aiAssistantPlugin, consoleEmailAdapter, field, seoFieldsPlugin, type RVCMSConfig`
      : `aiAssistantPlugin, consoleEmailAdapter, field, readingTimePlugin, seoFieldsPlugin, type RVCMSConfig`;
  const imports: string[] = [
    `import { ${coreImports} } from '@rvcms/core';`,
  ];

  if (opts.db === 'postgres') {
    imports.push(`import { postgresAdapter } from '@rvcms/db-postgres';`);
  } else if (opts.db === 'mysql') {
    imports.push(`import { mysqlAdapter } from '@rvcms/db-mysql';`);
  } else {
    imports.push(`import { sqliteAdapter } from '@rvcms/db-sqlite';`);
  }

  if (opts.email === 'smtp') {
    imports.push(`import { createSmtpFromEnv } from '@rvcms/email-smtp';`);
  }

  imports.push(`import { createLocalCMS, createRevalidateHooks } from '@rvcms/next';`);

  if (opts.storage === 's3') {
    imports.push(`import { s3StorageAdapter } from '@rvcms/storage-s3';`);
  } else {
    imports.push(`import { localStorageAdapter } from '@rvcms/storage-local';`);
  }

  const dbBlock =
    opts.db === 'postgres'
      ? `    db: postgresAdapter({
      connectionString:
        process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/rvcms',
    }),`
      : opts.db === 'mysql'
        ? `    db: mysqlAdapter({
      uri:
        process.env.DATABASE_URL ?? 'mysql://root:root@localhost:3306/rvcms',
    }),`
        : `    db: sqliteAdapter({
      url: process.env.SQLITE_URL ?? 'file:./rvcms.db',
      authToken: process.env.SQLITE_AUTH_TOKEN || undefined,
    }),`;

  const storageBlock =
    opts.storage === 's3'
      ? `    storage: s3StorageAdapter({
      bucket: process.env.S3_BUCKET ?? 'my-rvcms-media',
      region: process.env.S3_REGION ?? 'us-east-1',
      endpoint: process.env.S3_ENDPOINT || undefined,
      publicUrlBase: process.env.S3_PUBLIC_URL || undefined,
      credentials:
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: process.env.S3_ACCESS_KEY_ID,
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    }),`
      : `    storage: localStorageAdapter({
      directory: process.env.UPLOAD_DIR ?? './uploads',
      publicUrlBase: '/api/cms/media/file',
    }),`;

  const emailBlock =
    opts.email === 'smtp'
      ? `    email:
      createSmtpFromEnv() ??
      consoleEmailAdapter({
        defaultFrom: process.env.SMTP_FROM ?? 'rvcms <noreply@rvcms.local>',
      }),`
      : `    email: consoleEmailAdapter({
      defaultFrom: process.env.SMTP_FROM ?? 'rvcms <noreply@rvcms.local>',
    }),`;

  let collectionsBlock: string;
  let globalsBlock: string;

  if (opts.template === 'minimal') {
    collectionsBlock = `    collections: [
      {
        slug: 'pages',
        label: 'Page',
        pluralLabel: 'Pages',
        drafts: true,
        softDelete: true,
        admin: {
          listColumns: ['title', 'slug', 'updatedAt'],
          useAsTitle: 'title',
          defaultSort: '-updatedAt',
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
        hooks: createRevalidateHooks({ paths: ['/'], tags: ['pages'] }),
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.textarea('summary', { rows: 3 }),
        ],
      },
    ],`;
    globalsBlock = `    globals: [
      {
        slug: 'site_settings',
        label: 'Site Settings',
        access: {
          read: () => true,
          update: ({ req }) => req.user?.role === 'admin',
        },
        fields: [
          field.text('siteName', { defaultValue: '${opts.projectName}' }),
          field.text('tagline', { defaultValue: 'Powered by rvcms + Next.js' }),
        ],
      },
    ],`;
  } else if (opts.template === 'blog') {
    collectionsBlock = `    collections: [
      {
        slug: 'categories',
        label: 'Category',
        pluralLabel: 'Categories',
        drafts: false,
        admin: {
          listColumns: ['name', 'slug', 'updatedAt'],
          useAsTitle: 'name',
          defaultSort: 'name',
        },
        access: {
          read: () => true,
          create: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          update: ({ req }) =>
            req.user?.role === 'admin' || req.user?.role === 'editor',
          delete: ({ req }) => req.user?.role === 'admin',
        },
        fields: [
          field.text('name', { required: true }),
          field.slug('slug', { from: 'name', required: true, unique: true }),
          field.textarea('description', { rows: 2 }),
        ],
      },
      {
        slug: 'posts',
        label: 'Post',
        pluralLabel: 'Posts',
        drafts: true,
        softDelete: true,
        versions: { maxPerDoc: 25 },
        admin: {
          listColumns: ['title', 'slug', 'category', 'updatedAt'],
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
          field.relation('category', {
            relationTo: 'categories',
            admin: { position: 'sidebar' },
          }),
          field.media('coverImage', { admin: { position: 'sidebar' } }),
          field.boolean('featured', {
            defaultValue: false,
            admin: { position: 'sidebar' },
          }),
          field.date('publishedAt', {
            includeTime: true,
            admin: { position: 'sidebar' },
          }),
        ],
      },
    ],`;
    globalsBlock = `    globals: [
      {
        slug: 'site_settings',
        label: 'Site Settings',
        access: {
          read: () => true,
          update: ({ req }) => req.user?.role === 'admin',
        },
        fields: [
          field.text('siteName', { defaultValue: '${opts.projectName}' }),
          field.text('tagline', { defaultValue: 'Stories, guides, and release notes.' }),
        ],
      },
    ],`;
  } else {
    collectionsBlock = `    collections: [
      {
        slug: 'pages',
        label: 'Page',
        pluralLabel: 'Pages',
        drafts: true,
        softDelete: true,
        versions: { maxPerDoc: 25 },
        admin: {
          listColumns: ['title', 'slug', 'updatedAt'],
          useAsTitle: 'title',
          previewPath: '/:slug',
          defaultSort: '-updatedAt',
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
        hooks: createRevalidateHooks({ paths: ['/'], tags: ['pages'] }),
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.textarea('excerpt', { rows: 2 }),
          field.select('themeOverride', {
            label: 'Theme Override (optional)',
            admin: { position: 'sidebar' },
            options: [
              { label: 'Editorial Paper', value: 'editorial-paper' },
              { label: 'SaaS Obsidian', value: 'saas-obsidian' },
              { label: 'Boutique Commerce', value: 'boutique-commerce' },
              { label: 'Swiss Studio', value: 'swiss-studio' },
              { label: 'Clean Corporate', value: 'clean-corporate' },
              { label: 'Minimal Writer', value: 'minimal-writer' },
            ],
          }),
          field.blocks('sections', {
            label: 'Page Sections',
            blocks: [
              {
                type: 'hero',
                label: 'Hero Section',
                fields: [
                  field.text('badge', { label: 'Eyebrow Badge' }),
                  field.text('headline', { label: 'Headline', required: true }),
                  field.textarea('subtitle', { label: 'Subtitle', rows: 3 }),
                  field.text('imageUrl', { label: 'Hero Image URL' }),
                  field.text('imageAlt', { label: 'Hero Image Alt Text' }),
                  field.text('ctaLabel', { label: 'Button Label' }),
                  field.text('ctaUrl', { label: 'Button URL' }),
                ],
              },
              {
                type: 'features',
                label: 'Features Grid',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.array('items', {
                    label: 'Feature Items',
                    fields: [
                      field.text('title', { label: 'Title', required: true }),
                      field.textarea('description', { label: 'Description', rows: 2 }),
                      field.text('imageUrl', { label: 'Image URL' }),
                      field.text('imageAlt', { label: 'Image Alt Text' }),
                    ],
                  }),
                ],
              },
              {
                type: 'stats',
                label: 'Stats Strip',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.array('items', {
                    label: 'Metrics',
                    fields: [
                      field.text('value', { label: 'Value', required: true }),
                      field.text('label', { label: 'Label', required: true }),
                      field.text('note', { label: 'Short Note' }),
                    ],
                  }),
                ],
              },
              {
                type: 'split',
                label: 'Image + Text Split',
                fields: [
                  field.text('eyebrow', { label: 'Eyebrow' }),
                  field.text('heading', { label: 'Heading', required: true }),
                  field.textarea('body', { label: 'Body Copy', rows: 3 }),
                  field.text('imageUrl', { label: 'Image URL' }),
                  field.text('imageAlt', { label: 'Image Alt Text' }),
                  field.select('imagePosition', {
                    label: 'Image Position',
                    defaultValue: 'right',
                    options: [
                      { label: 'Right', value: 'right' },
                      { label: 'Left', value: 'left' },
                    ],
                  }),
                  field.text('ctaLabel', { label: 'Button Label' }),
                  field.text('ctaUrl', { label: 'Button URL' }),
                ],
              },
              {
                type: 'testimonials',
                label: 'Testimonials',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.array('items', {
                    label: 'Quotes',
                    fields: [
                      field.textarea('quote', { label: 'Quote', rows: 3, required: true }),
                      field.text('author', { label: 'Author Name', required: true }),
                      field.text('role', { label: 'Role / Company' }),
                      field.text('avatarUrl', { label: 'Avatar URL' }),
                    ],
                  }),
                ],
              },
              {
                type: 'richtext',
                label: 'Rich Text Section',
                fields: [
                  field.richtext('content', {
                    label: 'Content',
                    format: 'tiptap-json',
                    required: true,
                  }),
                ],
              },
              {
                type: 'pricing',
                label: 'Pricing Plans',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.array('plans', {
                    label: 'Plans',
                    fields: [
                      field.text('name', { label: 'Plan Name', required: true }),
                      field.text('price', { label: 'Price', required: true }),
                      field.textarea('features', {
                        label: 'Features (one per line)',
                        rows: 4,
                      }),
                      field.text('ctaLabel', { label: 'Button Label' }),
                      field.text('ctaUrl', { label: 'Button URL' }),
                    ],
                  }),
                ],
              },
              {
                type: 'posts',
                label: 'Latest Posts Grid',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.number('limit', { label: 'Max Posts', defaultValue: 6 }),
                ],
              },
              {
                type: 'gallery',
                label: 'Media Gallery',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.select('columns', {
                    label: 'Columns',
                    defaultValue: '3',
                    options: [
                      { label: '3 Columns', value: '3' },
                      { label: '2 Columns', value: '2' },
                      { label: '4 Columns', value: '4' },
                    ],
                  }),
                  field.array('items', {
                    label: 'Gallery Images',
                    fields: [
                      field.text('imageUrl', { label: 'Image URL', required: true }),
                      field.text('caption', { label: 'Caption' }),
                      field.text('alt', { label: 'Alt Text' }),
                    ],
                  }),
                ],
              },
              {
                type: 'faq',
                label: 'FAQ Accordion',
                fields: [
                  field.text('heading', { label: 'Section Heading' }),
                  field.array('items', {
                    label: 'Questions',
                    fields: [
                      field.text('question', { label: 'Question', required: true }),
                      field.textarea('answer', {
                        label: 'Answer',
                        rows: 2,
                        required: true,
                      }),
                    ],
                  }),
                ],
              },
              {
                type: 'form',
                label: 'Embedded Form',
                fields: [
                  field.text('heading', { label: 'Heading' }),
                  field.text('formSlug', {
                    label: 'Form Slug (from /admin/forms)',
                    required: true,
                  }),
                ],
              },
              {
                type: 'cta',
                label: 'CTA Banner',
                fields: [
                  field.text('heading', { label: 'Heading', required: true }),
                  field.textarea('description', { label: 'Description', rows: 2 }),
                  field.text('backgroundImageUrl', { label: 'Background Image URL' }),
                  field.text('buttonLabel', { label: 'Button Label' }),
                  field.text('buttonUrl', { label: 'Button URL' }),
                ],
              },
            ],
          }),
        ],
      },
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
        hooks: createRevalidateHooks({ paths: ['/'], tags: ['posts'] }),
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true, unique: true }),
          field.textarea('excerpt', { rows: 3 }),
          field.richtext('content', { format: 'tiptap-json' }),
          field.media('coverImage', { admin: { position: 'sidebar' } }),
        ],
      },
    ],`;
    globalsBlock = `    globals: [
      {
        slug: 'site_settings',
        label: 'Site Settings',
        access: {
          read: () => true,
          update: ({ req }) => req.user?.role === 'admin',
        },
        fields: [
          field.text('siteName', { defaultValue: '${opts.projectName}' }),
          field.text('tagline', {
            defaultValue: 'Modular landing pages powered by rvcms.',
          }),
          field.text('homePageSlug', { defaultValue: 'home' }),
          field.text('headerCtaLabel', { defaultValue: 'Open Admin' }),
          field.text('headerCtaUrl', { defaultValue: '/admin' }),
          field.text('footerText', {
            defaultValue:
              'Built with rvcms — database-agnostic headless CMS for Next.js.',
          }),
        ],
      },
    ],`;
  }

  const pluginsBlock =
    opts.template === 'minimal'
      ? `    plugins: [
      seoFieldsPlugin(),
      aiAssistantPlugin(),
    ],`
      : `    plugins: [
      seoFieldsPlugin(),
      readingTimePlugin(),
      aiAssistantPlugin(),
    ],`;

  return `${imports.join('\n')}

export function buildConfig(): RVCMSConfig {
  return {
${dbBlock}
${storageBlock}
${emailBlock}
${pluginsBlock}
${collectionsBlock}
${globalsBlock}
  };
}

export const getCMS = createLocalCMS(buildConfig);
`;
}

function buildGlobalsCss(): string {
  return `:root {
  --bg: #f6f1e9;
  --site-bg: var(--bg);
  --surface: #fdfaf5;
  --surface-alt: #efe8db;
  --surface-hover: #f2ece1;
  --input-bg: #ffffff;
  --ink: #181512;
  --muted: #57534e;
  --subtle: #78716c;
  --border: #dfd7c9;
  --border-subtle: #e6dfd2;
  --dot: #d8cfbe;
  --accent: #0f766e;
  --site-accent: var(--accent);
  --font-sans: var(--font-rvcms-sans), ui-sans-serif, system-ui, -apple-system, sans-serif;
  --font-serif: var(--font-rvcms-serif), Georgia, serif;
  --font-mono: var(--font-rvcms-mono), ui-monospace, SFMono-Regular, monospace;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
}

body {
  margin: 0;
  font-family: var(--font-sans);
  background: var(--bg);
  color: var(--ink);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

a {
  color: inherit;
}

a:focus-visible,
button:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

img {
  max-width: 100%;
}

/* Display typography */
.rv-display {
  font-family: var(--font-serif);
  font-weight: 400;
  letter-spacing: -0.015em;
}

/* Core layout utilities (shared across minimal, blog, and landing) */
.rv-page {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

.rv-container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 2.5rem 1.25rem;
}

.rv-main {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 2.5rem 1.25rem 4rem;
  flex: 1 0 auto;
}

@media (min-width: 640px) {
  .rv-main {
    padding: 3.5rem 1.75rem 5rem;
  }
}

/* Sticky editorial site header */
.rv-sticky-header {
  position: sticky;
  top: 0;
  z-index: 40;
  border-bottom: 1px solid var(--border-subtle);
  background-color: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.rv-header-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0.9rem 1.25rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

@media (min-width: 640px) {
  .rv-header-inner {
    padding: 1rem 1.75rem;
  }
}

.rv-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
  margin-bottom: 2.5rem;
}

.rv-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-family: var(--font-serif);
  font-size: 1.35rem;
  font-weight: 400;
  letter-spacing: -0.01em;
  text-decoration: none;
  color: var(--ink);
}

.rv-brand-dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 999px;
  background: var(--accent);
  flex-shrink: 0;
}

/* Editorial footer */
.rv-footer {
  border-top: 1px solid var(--border-subtle);
  background: var(--surface);
}

.rv-footer-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 2rem 1.25rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

@media (min-width: 640px) {
  .rv-footer-inner {
    padding: 2.25rem 1.75rem;
  }
}

.rv-footer-note {
  margin: 0;
  font-size: 0.85rem;
  color: var(--subtle);
}

/* Buttons */
.rv-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  background: var(--accent);
  color: #ffffff;
  text-decoration: none;
  border: 1px solid transparent;
  padding: 0.625rem 1.25rem;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 12px 26px -14px var(--accent);
  transition: transform 0.2s ease, opacity 0.2s ease, border-color 0.2s ease;
}

.rv-btn:hover {
  transform: translateY(-1px);
  opacity: 0.94;
}

.rv-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.rv-btn-lg {
  padding: 0.85rem 1.75rem;
  font-size: 0.9rem;
}

.rv-btn-block {
  width: 100%;
}

.rv-btn-outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  background: var(--surface);
  color: var(--ink);
  text-decoration: none;
  border: 1px solid var(--border);
  padding: 0.625rem 1.25rem;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s ease, color 0.2s ease, transform 0.2s ease;
}

.rv-btn-outline:hover {
  border-color: var(--accent);
  color: var(--accent);
  transform: translateY(-1px);
}

/* Shared cards & utility */
.rv-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 1.5rem;
  padding: 1.75rem;
  margin-bottom: 1.25rem;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
}

.rv-card a:not(.rv-btn):not(.rv-btn-outline) {
  color: var(--accent);
}

.rv-link {
  color: var(--accent);
  font-weight: 600;
  text-decoration: none;
}

.rv-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.rv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1.25rem;
  margin-top: 1rem;
}

.rv-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
  background: color-mix(in srgb, var(--surface) 85%, transparent);
  padding: 0.35rem 0.9rem;
  border-radius: 999px;
}

.rv-badge-dot {
  width: 0.4rem;
  height: 0.4rem;
  border-radius: 999px;
  background: var(--accent);
}

.rv-muted {
  color: var(--muted);
}

.rv-subtle {
  color: var(--subtle);
}

/* Modular section stack & shared headers */
.rv-sections {
  display: flex;
  flex-direction: column;
  gap: 5rem;
}

@media (min-width: 640px) {
  .rv-sections {
    gap: 6rem;
  }
}

.rv-section-block {
  scroll-margin-top: 6rem;
}

.rv-section-space {
  display: flex;
  flex-direction: column;
  gap: 2.5rem;
}

.rv-section-header {
  max-width: 42rem;
  margin: 0 auto;
  text-align: center;
}

.rv-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.22em;
  color: var(--accent);
}

.rv-eyebrow-line {
  width: 1.25rem;
  height: 1px;
  background: color-mix(in srgb, var(--accent) 50%, transparent);
}

.rv-section-title {
  margin: 0.75rem 0 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(1.85rem, 3.6vw, 2.65rem);
  line-height: 1.12;
  letter-spacing: -0.015em;
  color: var(--ink);
}

/* 1. Hero Section */
.rv-hero {
  position: relative;
  overflow: hidden;
  border-radius: 1.75rem;
  border: 1px solid var(--border);
  padding: 4rem 1.5rem;
  text-align: center;
  box-shadow: 0 24px 60px -34px rgba(24, 21, 18, 0.22);
  background-color: var(--surface);
  background-image:
    radial-gradient(
      ellipse 70% 55% at 50% -8%,
      color-mix(in srgb, var(--accent) 16%, transparent),
      transparent 72%
    ),
    radial-gradient(
      ellipse 45% 45% at 92% 85%,
      color-mix(in srgb, var(--accent) 9%, transparent),
      transparent 70%
    ),
    radial-gradient(var(--dot) 0.85px, transparent 0.85px);
  background-size: auto, auto, 22px 22px;
}

@media (min-width: 640px) {
  .rv-hero {
    padding: 6rem 3rem;
  }
}

.rv-hero-inner {
  max-width: 48rem;
  margin: 0 auto;
}

.rv-hero-title {
  margin: 1.5rem 0 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(2.35rem, 5.5vw, 3.85rem);
  line-height: 1.06;
  letter-spacing: -0.02em;
  color: var(--ink);
}

.rv-hero-subtitle {
  margin: 1.5rem auto 0;
  max-width: 40rem;
  font-size: clamp(1rem, 1.5vw, 1.125rem);
  line-height: 1.65;
  color: var(--muted);
}

.rv-hero-actions {
  margin-top: 2.25rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

.rv-hero-meta {
  max-width: 36rem;
  margin: 3.5rem auto 0;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.5rem 1.25rem;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: var(--subtle);
}

/* 2. Features Grid */
.rv-features-grid {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr;
}

@media (min-width: 640px) {
  .rv-features-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-features-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.rv-feature-card {
  position: relative;
  overflow: hidden;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface);
  padding: 1.65rem;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.25);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.rv-feature-card::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 2px;
  background: var(--accent);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.3s ease;
}

.rv-feature-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

.rv-feature-card:hover::before {
  transform: scaleX(1);
}

.rv-feature-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 2rem;
  padding: 0 0.5rem;
  border-radius: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.rv-feature-title {
  margin: 1.2rem 0 0;
  font-size: 1.125rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.rv-feature-desc {
  margin: 0.6rem 0 0;
  font-size: 0.9rem;
  line-height: 1.6;
  color: var(--muted);
}

/* 3. Stats Strip */
.rv-stats-strip {
  display: grid;
  overflow: hidden;
  border-radius: 1.5rem;
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.2);
  grid-template-columns: 1fr;
}

.rv-stats-cols-2 {
  grid-template-columns: 1fr;
}

.rv-stats-cols-4 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (min-width: 640px) {
  .rv-stats-cols-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rv-stats-cols-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-stats-cols-4 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.rv-stat-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 2rem 1.5rem;
  border-top: 1px solid var(--border-subtle);
}

.rv-stat-cell:first-child {
  border-top: none;
}

@media (min-width: 640px) {
  .rv-stats-strip:not(.rv-stats-cols-4) .rv-stat-cell {
    border-top: none;
    border-left: 1px solid var(--border-subtle);
  }
  .rv-stats-strip:not(.rv-stats-cols-4) .rv-stat-cell:first-child {
    border-left: none;
  }
}

@media (min-width: 1024px) {
  .rv-stats-cols-4 .rv-stat-cell {
    border-top: none;
    border-left: 1px solid var(--border-subtle);
  }
  .rv-stats-cols-4 .rv-stat-cell:first-child {
    border-left: none;
  }
}

.rv-stat-value {
  font-family: var(--font-serif);
  font-size: clamp(2.25rem, 4vw, 3rem);
  font-weight: 400;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}

.rv-stat-label {
  margin-top: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
}

.rv-stat-note {
  margin-top: 0.25rem;
  font-size: 0.78rem;
  color: var(--subtle);
}

/* 4. Image + Text Split */
.rv-split {
  overflow: hidden;
  border-radius: 1.75rem;
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: 0 18px 40px -28px rgba(24, 21, 18, 0.22);
}

.rv-split-grid {
  display: grid;
  align-items: center;
  gap: 2rem;
  padding: 1.75rem;
}

@media (min-width: 640px) {
  .rv-split-grid {
    padding: 2.5rem;
  }
}

@media (min-width: 1024px) {
  .rv-split-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3rem;
  }
  .rv-split-left .rv-split-copy {
    order: 2;
  }
  .rv-split-left .rv-split-media {
    order: 1;
  }
}

.rv-split-copy {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  align-items: flex-start;
}

.rv-split-heading {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(1.85rem, 3.2vw, 2.45rem);
  line-height: 1.12;
  letter-spacing: -0.015em;
  color: var(--ink);
}

.rv-split-body {
  margin: 0;
  font-size: 1rem;
  line-height: 1.65;
  color: var(--muted);
}

.rv-split-frame {
  overflow: hidden;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface-alt);
}

.rv-split-img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.rv-split-placeholder {
  aspect-ratio: 4 / 3;
  width: 100%;
  border-radius: 1rem;
  border: 1px solid var(--border);
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background-color: var(--surface);
  background-image:
    radial-gradient(
      ellipse 70% 55% at 50% -8%,
      color-mix(in srgb, var(--accent) 14%, transparent),
      transparent 72%
    ),
    radial-gradient(var(--dot) 0.85px, transparent 0.85px);
  background-size: auto, 22px 22px;
}

.rv-placeholder-dots {
  display: flex;
  gap: 0.45rem;
}

.rv-placeholder-dots span {
  width: 0.625rem;
  height: 0.625rem;
  border-radius: 999px;
  background: var(--border);
}

.rv-placeholder-dots span:last-child {
  background: var(--accent);
}

.rv-placeholder-bars {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.rv-placeholder-bar {
  height: 0.7rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--subtle) 28%, transparent);
}

.rv-placeholder-bar-accent {
  width: 40%;
  background: color-mix(in srgb, var(--accent) 32%, transparent);
}

.rv-placeholder-bar-title {
  width: 80%;
  height: 1.4rem;
  border-radius: 0.45rem;
  background: color-mix(in srgb, var(--ink) 78%, transparent);
}

.rv-placeholder-caption {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: var(--subtle);
}

/* 5. Testimonials */
.rv-testimonials-grid {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr;
}

@media (min-width: 640px) {
  .rv-testimonials-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-testimonials-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.rv-testimonial-card {
  margin: 0;
  display: flex;
  flex-direction: column;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface);
  padding: 1.65rem;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
}

.rv-quote-mark {
  font-family: var(--font-serif);
  font-size: 3rem;
  line-height: 0.85;
  color: color-mix(in srgb, var(--accent) 50%, transparent);
}

.rv-testimonial-quote {
  margin: 0.65rem 0 0;
  flex: 1;
  font-size: 0.95rem;
  line-height: 1.65;
  color: var(--ink);
}

.rv-testimonial-footer {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.rv-avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
}

.rv-author-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink);
}

.rv-author-role {
  font-size: 0.78rem;
  color: var(--subtle);
}

/* 6. Rich Text Section & TipTap prose */
.rv-richtext-card {
  max-width: 768px;
  margin: 0 auto;
  border-radius: 1.5rem;
  border: 1px solid var(--border);
  background: var(--surface);
  padding: 2rem;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
}

@media (min-width: 640px) {
  .rv-richtext-card {
    padding: 2.75rem;
  }
}

.rv-richtext-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 1.5rem;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.2em;
  color: var(--accent);
}

.rv-richtext-eyebrow::before {
  content: '';
  width: 1.5rem;
  height: 1px;
  background: color-mix(in srgb, var(--accent) 60%, transparent);
}

.rv-richtext-rail {
  border-left: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  padding-left: 1.25rem;
}

@media (min-width: 640px) {
  .rv-richtext-rail {
    padding-left: 1.75rem;
  }
}

.rv-tiptap-content h2 {
  font-family: var(--font-serif);
  font-size: 1.7rem;
  font-weight: 400;
  margin: 1.4rem 0 0.6rem;
  line-height: 1.2;
  color: var(--ink);
}

.rv-tiptap-content h3 {
  font-size: 1.15rem;
  font-weight: 600;
  margin: 1.2rem 0 0.45rem;
  color: var(--ink);
}

.rv-tiptap-content p {
  margin: 0.65rem 0;
  color: var(--muted);
}

.rv-tiptap-content ul,
.rv-tiptap-content ol {
  padding-left: 1.5rem;
  margin: 0.75rem 0;
  color: var(--muted);
}

.rv-tiptap-content ul {
  list-style: disc;
}

.rv-tiptap-content ol {
  list-style: decimal;
}

.rv-tiptap-content blockquote {
  margin: 1.25rem 0;
  padding-left: 1rem;
  border-left: 3px solid var(--accent);
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 1.25rem;
  line-height: 1.45;
  color: var(--ink);
}

.rv-tiptap-content pre {
  margin: 1rem 0;
  padding: 0.85rem 1rem;
  border-radius: 0.5rem;
  border: 1px solid var(--border);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: 0.85rem;
  overflow-x: auto;
}

.rv-tiptap-content code {
  font-family: var(--font-mono);
  font-size: 0.875em;
  background: var(--surface-alt);
  padding: 0.1rem 0.35rem;
  border-radius: 0.3rem;
}

.rv-tiptap-content pre code {
  background: transparent;
  padding: 0;
}

.rv-tiptap-content a {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rv-tiptap-content img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 0.65rem;
  border: 1px solid var(--border);
  margin: 1rem 0;
}

/* 7. Pricing Plans */
.rv-pricing-grid {
  display: grid;
  align-items: stretch;
  gap: 1.25rem;
  grid-template-columns: 1fr;
}

@media (min-width: 640px) {
  .rv-pricing-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-pricing-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.rv-pricing-card {
  display: flex;
  flex-direction: column;
  border-radius: 1.5rem;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  padding: 1.85rem;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
}

.rv-pricing-featured {
  border-color: #181512;
  background: #181512;
  color: #faf7f2;
  box-shadow: 0 28px 60px -28px rgba(24, 21, 18, 0.55);
}

@media (min-width: 1024px) {
  .rv-pricing-featured {
    margin-block: -0.5rem;
    padding-block: 2.35rem;
  }
}

.rv-pricing-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.rv-pricing-name {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.65rem;
  font-weight: 400;
}

.rv-pricing-pill {
  flex-shrink: 0;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: var(--accent);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.14em;
}

.rv-pricing-price {
  margin-top: 1rem;
  font-family: var(--font-mono);
  font-size: 1.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}

.rv-pricing-featured .rv-pricing-price {
  color: #ffffff;
}

.rv-pricing-divider {
  height: 1px;
  margin: 1.5rem 0;
  background: var(--border-subtle);
}

.rv-pricing-featured .rv-pricing-divider {
  background: rgba(255, 255, 255, 0.15);
}

.rv-pricing-features {
  margin: 0;
  padding: 0;
  list-style: none;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  font-size: 0.9rem;
  color: var(--muted);
}

.rv-pricing-featured .rv-pricing-features {
  color: #e7e2d9;
}

.rv-pricing-features li {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.rv-check {
  width: 1.1rem;
  height: 1.1rem;
  margin-top: 0.15rem;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 0.625rem;
  font-weight: 700;
  background: color-mix(in srgb, var(--accent) 15%, transparent);
  color: var(--accent);
}

.rv-pricing-featured .rv-check {
  background: var(--accent);
  color: #ffffff;
}

.rv-pricing-cta {
  margin-top: 2rem;
}

/* 8. Latest Posts Grid */
.rv-posts-grid {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr;
}

@media (min-width: 640px) {
  .rv-posts-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-posts-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.rv-post-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface);
  text-decoration: none;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.25);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.rv-post-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}

.rv-post-cover {
  aspect-ratio: 16 / 10;
  width: 100%;
  overflow: hidden;
  background: var(--surface-alt);
}

.rv-post-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.rv-post-card:hover .rv-post-cover img {
  transform: scale(1.03);
}

.rv-post-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 1.5rem;
}

.rv-post-slug {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--subtle);
}

.rv-post-title {
  margin: 0.75rem 0 0;
  font-family: var(--font-serif);
  font-size: 1.35rem;
  font-weight: 400;
  line-height: 1.25;
  color: var(--ink);
  transition: color 0.2s ease;
}

.rv-post-card:hover .rv-post-title {
  color: var(--accent);
}

.rv-post-excerpt {
  margin: 0.65rem 0 0;
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rv-post-more {
  margin-top: auto;
  padding-top: 1.25rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--accent);
}

/* 9. Media Gallery & Lightbox */
.rv-gallery-grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: 1fr;
}

@media (min-width: 640px) {
  .rv-gallery-cols-2,
  .rv-gallery-cols-3,
  .rv-gallery-cols-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .rv-gallery-cols-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .rv-gallery-cols-4 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.rv-gallery-item {
  padding: 0;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface);
  text-align: left;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.rv-gallery-item:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}

.rv-gallery-thumb {
  width: 100%;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--surface-alt);
}

.rv-gallery-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.rv-gallery-item:hover .rv-gallery-thumb img {
  transform: scale(1.03);
}

.rv-gallery-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--ink);
}

.rv-gallery-caption-arrow {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--accent);
}

.rv-lightbox-dialog {
  width: min(94vw, 980px);
  margin: auto;
  padding: 0;
  border-radius: 1rem;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  overflow: hidden;
  box-shadow: 0 28px 65px -20px rgba(0, 0, 0, 0.55);
}

.rv-lightbox-dialog:modal {
  overscroll-behavior: contain;
}

.rv-lightbox-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: rgba(12, 10, 9, 0.62);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.rv-lightbox-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-subtle);
}

.rv-lightbox-meta {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.rv-lightbox-counter {
  flex-shrink: 0;
  padding: 0.15rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.rv-lightbox-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink);
}

.rv-lightbox-controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.rv-lightbox-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 2rem;
  padding: 0 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--input-bg);
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.rv-lightbox-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.rv-lightbox-stage {
  background: #12100e;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.rv-lightbox-stage img {
  display: block;
  max-width: 100%;
  max-height: 76vh;
  object-fit: contain;
  border-radius: 0.45rem;
}

/* 10. FAQ Accordion */
.rv-faq-wrap {
  max-width: 768px;
  margin: 0 auto;
}

.rv-faq-list {
  overflow: hidden;
  border-radius: 1.5rem;
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: 0 12px 30px -24px rgba(24, 21, 18, 0.22);
}

.rv-faq-details {
  padding: 1.25rem 1.5rem;
  border-top: 1px solid var(--border-subtle);
}

.rv-faq-details:first-child {
  border-top: none;
}

.rv-faq-details > summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  cursor: pointer;
  text-align: left;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ink);
  transition: color 0.15s ease;
}

.rv-faq-details > summary::-webkit-details-marker {
  display: none;
}

.rv-faq-details > summary:hover {
  color: var(--accent);
}

.rv-faq-chevron {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  color: var(--accent);
  transition: transform 0.22s ease;
}

.rv-faq-details[open] > summary .rv-faq-chevron {
  transform: rotate(90deg);
}

.rv-faq-details::details-content {
  interpolate-size: allow-keywords;
  overflow: clip;
  contain: layout;
}

.rv-faq-details:not([open])::details-content {
  block-size: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .rv-faq-details::details-content {
    transition: block-size, content-visibility, display;
    transition-duration: 0.28s;
    transition-timing-function: ease-in-out;
    transition-behavior: allow-discrete;
  }
}

.rv-faq-answer {
  padding: 0.75rem 0 0 1.75rem;
  font-size: 0.9rem;
  line-height: 1.65;
  color: var(--muted);
}

/* 11. Embedded Form */
.rv-form-wrap {
  max-width: 672px;
  margin: 0 auto;
}

.rv-form-card {
  border-radius: 1.5rem;
  border: 1px solid var(--border);
  background: var(--surface);
  padding: 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  box-shadow: 0 18px 40px -28px rgba(24, 21, 18, 0.28);
}

@media (min-width: 640px) {
  .rv-form-card {
    padding: 2.25rem;
  }
}

.rv-form-head {
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--border-subtle);
}

.rv-form-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.7rem;
  font-weight: 400;
  color: var(--ink);
}

.rv-form-desc {
  margin: 0.35rem 0 0;
  font-size: 0.875rem;
  color: var(--muted);
}

.rv-form-field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.rv-form-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink);
}

.rv-form-req {
  color: #c2410c;
  margin-left: 0.2rem;
}

.rv-form-control {
  width: 100%;
  border-radius: 0.65rem;
  border: 1px solid var(--border);
  background: var(--input-bg);
  color: var(--ink);
  font: inherit;
  font-size: 0.9rem;
  padding: 0.65rem 0.85rem;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.rv-form-control:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}

.rv-form-control:user-invalid {
  border-color: #c2410c;
  background-color: #fff7ed;
}

.rv-form-checkbox {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  font-size: 0.9rem;
  color: var(--ink);
  cursor: pointer;
}

.rv-form-checkbox input {
  margin-top: 0.2rem;
  accent-color: var(--accent);
}

.rv-form-alert {
  border-radius: 0.75rem;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
}

.rv-form-alert-success {
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
  font-weight: 500;
}

.rv-form-alert-error {
  border: 1px solid #fca5a5;
  background: #fef2f2;
  color: #b91c1c;
}

.rv-form-placeholder {
  border-radius: 1.5rem;
  border: 1px dashed var(--border);
  background: var(--surface);
  padding: 2rem;
  text-align: center;
  font-size: 0.875rem;
  color: var(--subtle);
}

/* 12. CTA Banner */
.rv-cta-banner {
  overflow: hidden;
  border-radius: 1.75rem;
  padding: 4rem 1.5rem;
  text-align: center;
  color: #faf7f2;
  box-shadow: 0 28px 60px -30px rgba(24, 21, 18, 0.65);
  background-color: #181512;
  background-image:
    radial-gradient(
      ellipse 60% 70% at 80% 10%,
      color-mix(in srgb, var(--accent) 36%, transparent),
      transparent 68%
    ),
    radial-gradient(
      ellipse 45% 55% at 15% 90%,
      color-mix(in srgb, var(--accent) 18%, transparent),
      transparent 72%
    );
}

@media (min-width: 640px) {
  .rv-cta-banner {
    padding: 5rem 3rem;
  }
}

.rv-cta-inner {
  max-width: 42rem;
  margin: 0 auto;
}

.rv-cta-eyebrow {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.22em;
  color: rgba(231, 226, 217, 0.72);
}

.rv-cta-heading {
  margin: 1rem 0 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(2rem, 4.5vw, 3.15rem);
  line-height: 1.08;
  color: #faf7f2;
}

.rv-cta-desc {
  margin: 1.25rem auto 0;
  max-width: 36rem;
  font-size: 1rem;
  line-height: 1.65;
  color: #d6d0c6;
}

.rv-cta-actions {
  margin-top: 2.25rem;
}

/* Blog article detail */
.rv-article {
  max-width: 820px;
  margin: 0 auto;
  border-radius: 1.75rem;
  border: 1px solid var(--border);
  background: var(--surface);
  padding: 2rem;
  box-shadow: 0 18px 40px -28px rgba(24, 21, 18, 0.22);
}

@media (min-width: 640px) {
  .rv-article {
    padding: 3rem;
  }
}

.rv-article-title {
  margin: 0.5rem 0 0;
  font-family: var(--font-serif);
  font-size: clamp(2rem, 4vw, 2.85rem);
  font-weight: 400;
  line-height: 1.12;
  color: var(--ink);
}

.rv-article-meta {
  margin: 0.75rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--subtle);
}

.rv-article-divider {
  border: none;
  border-top: 1px solid var(--border-subtle);
  margin: 1.75rem 0;
}
`;
}

function buildMinimalHomePage(): string {
  return `import Link from 'next/link';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const cms = await getCMS();
  const [settings, pages] = await Promise.all([
    cms.getGlobal('site_settings', { req: { user: null, overrideAccess: true } }),
    cms.find('pages', { status: 'published', limit: 20 }, { req: { user: null } }),
  ]);

  const siteName = String(settings.siteName ?? 'rvcms App');
  const tagline = String(settings.tagline ?? 'Powered by rvcms + Next.js');

  return (
    <main className="rv-container">
      <header className="rv-header">
        <Link href="/" className="rv-brand">{siteName}</Link>
        <Link href="/admin" className="rv-btn">Open Admin →</Link>
      </header>

      <section className="rv-card">
        <span className="rv-badge">Minimal Template</span>
        <h1>{siteName}</h1>
        <p className="rv-muted">{tagline}</p>
      </section>

      <section>
        <h2>Published Pages ({pages.totalDocs})</h2>
        {pages.docs.length === 0 ? (
          <div className="rv-card">
            <p className="rv-muted">
              No pages published yet. Open <Link href="/admin">/admin</Link> to create your first page.
            </p>
          </div>
        ) : (
          pages.docs.map((page) => (
            <article key={page.id} className="rv-card">
              <h3>{String(page.title ?? 'Untitled')}</h3>
              {page.summary ? <p className="rv-muted">{String(page.summary)}</p> : null}
            </article>
          ))
        )}
      </section>
    </main>
  );
}
`;
}

function buildBlogHomePage(): string {
  return `import Link from 'next/link';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const cms = await getCMS();
  const [settings, posts] = await Promise.all([
    cms.getGlobal('site_settings', { req: { user: null, overrideAccess: true } }),
    cms.find(
      'posts',
      { status: 'published', sort: '-createdAt', limit: 20, populate: ['category'] },
      { req: { user: null } },
    ),
  ]);

  const siteName = String(settings.siteName ?? 'rvcms Blog');
  const tagline = String(settings.tagline ?? 'Stories, guides, and release notes.');

  return (
    <main className="rv-container">
      <header className="rv-header">
        <Link href="/" className="rv-brand">{siteName}</Link>
        <Link href="/admin" className="rv-btn">Open Admin →</Link>
      </header>

      <section className="rv-card">
        <span className="rv-badge">Blog Template</span>
        <h1>{siteName}</h1>
        <p className="rv-muted">{tagline}</p>
      </section>

      <section className="rv-grid">
        {posts.docs.map((post) => {
          const slug = String(post.slug ?? post.id);
          return (
            <article key={post.id} className="rv-card">
              <h2>
                <Link href={\`/posts/\${slug}\`} style={{ textDecoration: 'none' }}>
                  {String(post.title ?? 'Untitled')}
                </Link>
              </h2>
              {post.excerpt ? <p className="rv-muted">{String(post.excerpt)}</p> : null}
              <Link href={\`/posts/\${slug}\`} style={{ color: 'var(--accent)', fontWeight: 600 }}>
                Read article →
              </Link>
            </article>
          );
        })}
      </section>
    </main>
  );
}
`;
}

function buildBlogPostPage(): string {
  return `import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TipTapMark[];
  content?: TipTapNode[];
}

function safeHref(raw: unknown): string {
  if (typeof raw !== 'string') return '#';
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\\\')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('mailto:')) {
    return trimmed;
  }
  return '#';
}

function renderInline(nodes: TipTapNode[] | undefined): ReactNode {
  if (!Array.isArray(nodes)) return null;
  return nodes.map((node, idx) => {
    if (node.type === 'hardBreak') return <br key={idx} />;
    if (node.type !== 'text') return renderNode(node, idx);
    let el: ReactNode = node.text ?? '';
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') el = <strong>{el}</strong>;
      else if (mark.type === 'italic') el = <em>{el}</em>;
      else if (mark.type === 'code') el = <code>{el}</code>;
      else if (mark.type === 'link') {
        el = (
          <a href={safeHref(mark.attrs?.href)} rel="noopener noreferrer">
            {el}
          </a>
        );
      }
    }
    return <span key={idx}>{el}</span>;
  });
}

function renderNode(node: TipTapNode, key: number): ReactNode {
  switch (node.type) {
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2);
      if (level <= 2) return <h2 key={key}>{renderInline(node.content)}</h2>;
      return <h3 key={key}>{renderInline(node.content)}</h3>;
    }
    case 'paragraph':
      return <p key={key}>{renderInline(node.content)}</p>;
    case 'bulletList':
      return (
        <ul key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderNode(c, j))}</li>
          ))}
        </ul>
      );
    case 'orderedList':
      return (
        <ol key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderNode(c, j))}</li>
          ))}
        </ol>
      );
    case 'blockquote':
      return (
        <blockquote key={key}>
          {(node.content ?? []).map((c, i) => renderNode(c, i))}
        </blockquote>
      );
    case 'codeBlock':
      return (
        <pre key={key}>
          <code>{(node.content ?? []).map((c) => c.text ?? '').join('')}</code>
        </pre>
      );
    case 'image': {
      const src = safeHref(node.attrs?.src);
      if (src === '#') return null;
      return (
        <img
          key={key}
          src={src}
          alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''}
        />
      );
    }
    default:
      return null;
  }
}

function renderRichText(doc: unknown) {
  if (!doc || typeof doc !== 'object') return null;
  const root = doc as TipTapNode;
  if (!Array.isArray(root.content)) return null;
  return root.content.map((block, idx) => renderNode(block, idx));
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cms = await getCMS();
  const [settings, res] = await Promise.all([
    cms.getGlobal('site_settings', { req: { user: null, overrideAccess: true } }),
    cms.find(
      'posts',
      {
        where: {
          and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
      },
      { req: { user: null } },
    ),
  ]);

  const post = res.docs[0];
  if (!post) notFound();

  const siteName = String(settings.siteName ?? 'rvcms Studio');
  const footerText = String(
    settings.footerText ?? 'Built with rvcms — database-agnostic headless CMS for Next.js.',
  );

  return (
    <div className="rv-page">
      <header className="rv-sticky-header">
        <div className="rv-header-inner">
          <Link href="/" className="rv-brand">
            <span className="rv-brand-dot" aria-hidden="true" />
            <span>{siteName}</span>
          </Link>
          <Link href="/admin" className="rv-btn">Edit in Admin →</Link>
        </div>
      </header>

      <main className="rv-main">
        <article className="rv-article">
          <Link href="/" className="rv-link" style={{ fontSize: '0.85rem' }}>
            ← Back home
          </Link>
          <h1 className="rv-article-title">{String(post.title ?? 'Untitled')}</h1>
          {typeof post.readingTimeMinutes === 'number' && post.readingTimeMinutes > 0 ? (
            <p className="rv-article-meta">{post.readingTimeMinutes} min read</p>
          ) : null}
          {post.excerpt ? (
            <p className="rv-muted" style={{ fontSize: '1.05rem', marginTop: '0.9rem' }}>
              {String(post.excerpt)}
            </p>
          ) : null}
          <hr className="rv-article-divider" />
          <div className="rv-tiptap-content">{renderRichText(post.content)}</div>
        </article>
      </main>

      <footer className="rv-footer">
        <div className="rv-footer-inner">
          <span className="rv-brand" style={{ fontSize: '1.1rem' }}>
            <span className="rv-brand-dot" aria-hidden="true" />
            <span>{siteName}</span>
          </span>
          <p className="rv-footer-note">{footerText}</p>
        </div>
      </footer>
    </div>
  );
}
`;
}

function buildGalleryLightbox(): string {
  return `'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

export interface GalleryItem {
  imageUrl: string;
  caption?: string;
  alt?: string;
}

function safeMediaUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\\\')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

export function GalleryLightbox({
  items,
  columns = 3,
}: {
  items: GalleryItem[];
  columns?: 2 | 3 | 4;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const safeItems = items
    .map((item) => ({ ...item, imageUrl: safeMediaUrl(item.imageUrl) ?? '' }))
    .filter((item) => Boolean(item.imageUrl));

  const openAt = (idx: number) => {
    setActiveIdx(idx);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  };

  const close = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    setActiveIdx(null);
  }, []);

  const showPrev = useCallback(() => {
    setActiveIdx((prev) =>
      prev === null ? null : (prev - 1 + safeItems.length) % safeItems.length,
    );
  }, [safeItems.length]);

  const showNext = useCallback(() => {
    setActiveIdx((prev) => (prev === null ? null : (prev + 1) % safeItems.length));
  }, [safeItems.length]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    if (activeIdx === null || safeItems.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        showPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        showNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIdx, safeItems.length, showPrev, showNext]);

  if (safeItems.length === 0) return null;

  const colClass =
    columns === 2
      ? 'rv-gallery-cols-2'
      : columns === 4
        ? 'rv-gallery-cols-4'
        : 'rv-gallery-cols-3';
  const current = activeIdx !== null ? safeItems[activeIdx] : null;

  return (
    <>
      <div className={\`rv-gallery-grid \${colClass}\`}>
        {safeItems.map((item, idx) => (
          <button
            key={\`\${item.imageUrl}-\${idx}\`}
            type="button"
            onClick={() => openAt(idx)}
            aria-label={item.caption || item.alt || \`Open image \${idx + 1}\`}
            className="rv-gallery-item"
          >
            <div className="rv-gallery-thumb">
              <img
                src={item.imageUrl}
                alt={item.alt || item.caption || \`Gallery image \${idx + 1}\`}
              />
            </div>
            {item.caption ? (
              <div className="rv-gallery-caption">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.caption}
                </span>
                <span className="rv-gallery-caption-arrow" aria-hidden="true">↗</span>
              </div>
            ) : null}
          </button>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setActiveIdx(null)}
        {...({ closedby: 'any' } as Record<string, unknown>)}
        className="rv-lightbox-dialog"
      >
        {current && activeIdx !== null ? (
          <div>
            <div className="rv-lightbox-bar">
              <div className="rv-lightbox-meta">
                <span className="rv-lightbox-counter">
                  {activeIdx + 1} / {safeItems.length}
                </span>
                <span id={titleId} className="rv-lightbox-title">
                  {current.caption || current.alt || 'Image Preview'}
                </span>
              </div>
              <div className="rv-lightbox-controls">
                {safeItems.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={showPrev}
                      aria-label="Previous image"
                      className="rv-lightbox-btn"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label="Next image"
                      className="rv-lightbox-btn"
                    >
                      →
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close lightbox"
                  className="rv-lightbox-btn"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="rv-lightbox-stage">
              <img
                src={current.imageUrl}
                alt={current.alt || current.caption || 'Preview'}
              />
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
`;
}

function buildDynamicFormEmbed(): string {
  return `'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';

interface PublicFormField {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'email' | 'textarea' | 'number' | 'select' | 'checkbox';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

interface PublicForm {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  fields: PublicFormField[];
  submitLabel: string;
  successMessage: string;
  honeypotField?: string | null;
}

function inferAutoComplete(field: PublicFormField): string | undefined {
  const name = field.name.toLowerCase();
  if (field.type === 'email' || name.includes('email')) return 'email';
  if (name === 'name' || name.includes('full_name') || name.includes('fullname')) {
    return 'name';
  }
  return undefined;
}

export function DynamicFormEmbed({ formSlug }: { formSlug: string }) {
  const instanceId = useId();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(\`/api/cms/forms/\${encodeURIComponent(formSlug)}/public\`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Form not found or inactive.');
        return (await res.json()) as PublicForm;
      })
      .then((data) => {
        if (!cancelled) setForm(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load form.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formSlug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, unknown> = { ...values };
      if (form.honeypotField) {
        payload[form.honeypotField] = honeypot;
      }
      const res = await fetch(
        \`/api/cms/forms/\${encodeURIComponent(formSlug)}/submit\`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? 'Submission failed.');
      }
      setSuccess(data.message ?? form.successMessage);
      setValues({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="rv-form-placeholder">Loading form...</div>;
  }

  if (!form) {
    return (
      <div className="rv-form-placeholder">
        {error ?? \`Form "\${formSlug}" is unavailable.\`}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="rv-form-card">
      <div className="rv-form-head">
        <h3 className="rv-form-title">{form.name}</h3>
        {form.description ? <p className="rv-form-desc">{form.description}</p> : null}
      </div>

      {success ? (
        <div role="status" className="rv-form-alert rv-form-alert-success">
          {success}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rv-form-alert rv-form-alert-error">
          {error}
        </div>
      ) : null}

      {form.honeypotField ? (
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          style={{ display: 'none' }}
          aria-hidden="true"
        />
      ) : null}

      {form.fields.map((f) => {
        const fieldId = \`\${instanceId}-\${f.id}\`;
        const autoComplete = inferAutoComplete(f);
        if (f.type === 'checkbox') {
          return (
            <label key={f.id} htmlFor={fieldId} className="rv-form-checkbox">
              <input
                id={fieldId}
                name={f.name}
                type="checkbox"
                required={Boolean(f.required)}
                checked={Boolean(values[f.name])}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.name]: e.target.checked }))
                }
              />
              <span>
                {f.label}
                {f.required ? <span className="rv-form-req">*</span> : null}
              </span>
            </label>
          );
        }

        return (
          <div key={f.id} className="rv-form-field">
            <label htmlFor={fieldId} className="rv-form-label">
              {f.label}
              {f.required ? <span className="rv-form-req">*</span> : null}
            </label>
            {f.type === 'textarea' ? (
              <textarea
                id={fieldId}
                name={f.name}
                rows={4}
                required={Boolean(f.required)}
                placeholder={f.placeholder}
                value={String(values[f.name] ?? '')}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.name]: e.target.value }))
                }
                className="rv-form-control"
              />
            ) : f.type === 'select' ? (
              <select
                id={fieldId}
                name={f.name}
                required={Boolean(f.required)}
                value={String(values[f.name] ?? '')}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.name]: e.target.value }))
                }
                className="rv-form-control"
              >
                <option value="">Select an option...</option>
                {(f.options ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={fieldId}
                name={f.name}
                type={f.type}
                required={Boolean(f.required)}
                autoComplete={autoComplete}
                placeholder={f.placeholder}
                value={String(values[f.name] ?? '')}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [f.name]:
                      f.type === 'number' ? e.target.valueAsNumber : e.target.value,
                  }))
                }
                className="rv-form-control"
              />
            )}
          </div>
        );
      })}

      <div>
        <button type="submit" disabled={submitting} className="rv-btn rv-btn-lg">
          {submitting ? 'Sending...' : form.submitLabel || 'Send Message'}
        </button>
      </div>
    </form>
  );
}
`;
}

function buildLandingRenderer(): string {
  return `import { rvcmsBlockProps } from '@rvcms/next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DynamicFormEmbed } from './dynamic-form-embed';
import { GalleryLightbox, type GalleryItem } from './gallery-lightbox';

type BlockRecord = {
  blockType?: string;
  [key: string]: unknown;
};

interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TipTapMark[];
  content?: TipTapNode[];
}

function safeHref(raw: unknown): string {
  if (typeof raw !== 'string') return '#';
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  if (
    (trimmed.startsWith('/') &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/\\\\')) ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:')
  ) {
    return trimmed;
  }
  return '#';
}

function safeMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\\\')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

function renderInline(nodes: TipTapNode[] | undefined): ReactNode {
  if (!Array.isArray(nodes)) return null;
  return nodes.map((node, idx) => {
    if (node.type === 'hardBreak') return <br key={idx} />;
    if (node.type !== 'text') return renderTipTapNode(node, idx);
    let el: ReactNode = node.text ?? '';
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') el = <strong>{el}</strong>;
      else if (mark.type === 'italic') el = <em>{el}</em>;
      else if (mark.type === 'code') el = <code>{el}</code>;
      else if (mark.type === 'link') {
        el = (
          <a href={safeHref(mark.attrs?.href)} rel="noopener noreferrer">
            {el}
          </a>
        );
      }
    }
    return <span key={idx}>{el}</span>;
  });
}

function renderTipTapNode(node: TipTapNode, key: number): ReactNode {
  switch (node.type) {
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2);
      if (level <= 2) return <h2 key={key}>{renderInline(node.content)}</h2>;
      return <h3 key={key}>{renderInline(node.content)}</h3>;
    }
    case 'paragraph':
      return <p key={key}>{renderInline(node.content)}</p>;
    case 'bulletList':
      return (
        <ul key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderTipTapNode(c, j))}</li>
          ))}
        </ul>
      );
    case 'orderedList':
      return (
        <ol key={key}>
          {(node.content ?? []).map((item, i) => (
            <li key={i}>{item.content?.map((c, j) => renderTipTapNode(c, j))}</li>
          ))}
        </ol>
      );
    case 'blockquote':
      return (
        <blockquote key={key}>
          {(node.content ?? []).map((c, i) => renderTipTapNode(c, i))}
        </blockquote>
      );
    case 'codeBlock':
      return (
        <pre key={key}>
          <code>{(node.content ?? []).map((c) => c.text ?? '').join('')}</code>
        </pre>
      );
    case 'image': {
      const src = safeMediaUrl(node.attrs?.src);
      if (!src) return null;
      return (
        <img
          key={key}
          src={src}
          alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''}
        />
      );
    }
    default:
      return null;
  }
}

function renderTipTap(doc: unknown): ReactNode {
  if (!doc || typeof doc !== 'object') return null;
  const root = doc as TipTapNode;
  if (!Array.isArray(root.content)) return null;
  return root.content.map((block, idx) => renderTipTapNode(block, idx));
}

function SectionHeader({
  eyebrow,
  heading,
  headingId,
}: {
  eyebrow: string;
  heading?: string;
  headingId?: string;
}) {
  return (
    <div className="rv-section-header">
      <div className="rv-eyebrow">
        <span className="rv-eyebrow-line" aria-hidden="true" />
        <span>{eyebrow}</span>
        <span className="rv-eyebrow-line" aria-hidden="true" />
      </div>
      {heading ? (
        <h2 id={headingId} className="rv-section-title">
          {heading}
        </h2>
      ) : null}
    </div>
  );
}

const BLOCK_ANCHORS: Record<string, string> = {
  hero: 'hero',
  stats: 'stats',
  features: 'features',
  split: 'showcase',
  testimonials: 'testimonials',
  richtext: 'about',
  pricing: 'pricing',
  posts: 'posts',
  gallery: 'gallery',
  faq: 'faq',
  form: 'contact',
  cta: 'cta',
};

export function LandingBlocks({
  sections,
  posts = [],
}: {
  sections: unknown;
  posts?: Array<Record<string, unknown>>;
}) {
  const blocks = Array.isArray(sections) ? (sections as BlockRecord[]) : [];
  if (blocks.length === 0) return null;

  const seenCounts = new Map<string, number>();
  const getAnchorId = (blockType?: string): string | undefined => {
    if (!blockType) return undefined;
    const base = BLOCK_ANCHORS[blockType];
    if (!base) return undefined;
    const count = (seenCounts.get(base) ?? 0) + 1;
    seenCounts.set(base, count);
    return count === 1 ? base : \`\${base}-\${count}\`;
  };

  return (
    <div className="rv-sections">
      {blocks.map((block, idx) => {
        const key = \`\${block.blockType ?? 'block'}-\${idx}\`;
        const sectionId = getAnchorId(block.blockType);
        const content = (() => {
          switch (block.blockType) {
            case 'hero': {
              const headline = String(block.headline ?? block.heading ?? '');
              const subtitle = String(block.subtitle ?? block.subheading ?? '').trim();
              const badge = typeof block.badge === 'string' ? block.badge.trim() : '';
              const ctaUrl = typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
              return (
                <section id={sectionId} className="rv-hero rv-section-block">
                  <div className="rv-hero-inner">
                    {badge ? (
                      <span className="rv-badge">
                        <span className="rv-badge-dot" aria-hidden="true" />
                        <span>{badge}</span>
                      </span>
                    ) : null}
                    <h1 className="rv-hero-title">
                      {headline || 'Build faster with rvcms'}
                    </h1>
                    {subtitle ? <p className="rv-hero-subtitle">{subtitle}</p> : null}
                    {ctaUrl ? (
                      <div className="rv-hero-actions">
                        <Link href={safeHref(ctaUrl)} className="rv-btn rv-btn-lg">
                          <span>{String(block.ctaLabel || 'Get Started')}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  <div className="rv-hero-meta">
                    <span>Modular Block Engine</span>
                    <span aria-hidden="true">•</span>
                    <span>Live Split Preview</span>
                    <span aria-hidden="true">•</span>
                    <span>100% Editable in Studio</span>
                  </div>
                </section>
              );
            }

            case 'features': {
              const items = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader eyebrow="Capabilities" heading={heading} />
                  <div className="rv-features-grid">
                    {items.map((item, i) => (
                      <article key={i} className="rv-feature-card">
                        <span className="rv-feature-index">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <h3 className="rv-feature-title">{String(item.title ?? '')}</h3>
                        {typeof item.description === 'string' && item.description.trim() ? (
                          <p className="rv-feature-desc">{item.description}</p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </section>
              );
            }

            case 'stats': {
              const items = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              if (items.length === 0) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              const colClass =
                items.length <= 2
                  ? 'rv-stats-cols-2'
                  : items.length === 3
                    ? 'rv-stats-cols-3'
                    : 'rv-stats-cols-4';
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  {heading ? (
                    <SectionHeader eyebrow="By The Numbers" heading={heading} />
                  ) : null}
                  <div className={\`rv-stats-strip \${colClass}\`}>
                    {items.map((item, i) => (
                      <div key={i} className="rv-stat-cell">
                        <div className="rv-stat-value">{String(item.value ?? '')}</div>
                        <div className="rv-stat-label">{String(item.label ?? '')}</div>
                        {typeof item.note === 'string' && item.note.trim() ? (
                          <div className="rv-stat-note">{item.note}</div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              );
            }

            case 'split': {
              const imageUrl = safeMediaUrl(block.imageUrl);
              const imageAlt =
                typeof block.imageAlt === 'string' && block.imageAlt.trim()
                  ? block.imageAlt.trim()
                  : String(block.heading ?? 'Feature preview');
              const imageLeft = block.imagePosition === 'left';
              const ctaUrl = typeof block.ctaUrl === 'string' ? block.ctaUrl.trim() : '';
              return (
                <section id={sectionId} className="rv-split rv-section-block">
                  <div
                    className={\`rv-split-grid\${imageLeft ? ' rv-split-left' : ''}\`}
                  >
                    <div className="rv-split-copy">
                      {typeof block.eyebrow === 'string' && block.eyebrow.trim() ? (
                        <span className="rv-badge">{block.eyebrow}</span>
                      ) : null}
                      <h2 className="rv-split-heading">
                        {String(block.heading ?? '')}
                      </h2>
                      {typeof block.body === 'string' && block.body.trim() ? (
                        <p className="rv-split-body">{block.body}</p>
                      ) : null}
                      {ctaUrl ? (
                        <Link href={safeHref(ctaUrl)} className="rv-btn rv-btn-lg">
                          <span>{String(block.ctaLabel || 'Learn More')}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      ) : null}
                    </div>
                    <div className="rv-split-media">
                      {imageUrl ? (
                        <div className="rv-split-frame">
                          <img src={imageUrl} alt={imageAlt} className="rv-split-img" />
                        </div>
                      ) : (
                        <div className="rv-split-placeholder">
                          <div className="rv-placeholder-dots">
                            <span />
                            <span />
                            <span />
                          </div>
                          <div className="rv-placeholder-bars">
                            <div className="rv-placeholder-bar rv-placeholder-bar-accent" />
                            <div className="rv-placeholder-bar rv-placeholder-bar-title" />
                            <div className="rv-placeholder-bar" style={{ width: '75%' }} />
                            <div className="rv-placeholder-bar" style={{ width: '50%' }} />
                          </div>
                          <div className="rv-placeholder-caption">
                            Add an Image URL in Studio to preview media
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            case 'testimonials': {
              const items = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              if (items.length === 0) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader eyebrow="Social Proof" heading={heading} />
                  <div className="rv-testimonials-grid">
                    {items.map((item, i) => {
                      const author = String(item.author ?? 'Anonymous');
                      const initial = author.trim().charAt(0).toUpperCase() || 'A';
                      return (
                        <figure key={i} className="rv-testimonial-card">
                          <div className="rv-quote-mark" aria-hidden="true">“</div>
                          <blockquote className="rv-testimonial-quote">
                            {String(item.quote ?? '')}
                          </blockquote>
                          <figcaption className="rv-testimonial-footer">
                            <span className="rv-avatar">{initial}</span>
                            <div>
                              <div className="rv-author-name">{author}</div>
                              {typeof item.role === 'string' && item.role.trim() ? (
                                <div className="rv-author-role">{item.role}</div>
                              ) : null}
                            </div>
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                </section>
              );
            }

            case 'richtext':
              return (
                <section id={sectionId} className="rv-richtext-card rv-section-block">
                  <div className="rv-richtext-eyebrow">Editorial Notes</div>
                  <div className="rv-richtext-rail rv-tiptap-content">
                    {renderTipTap(block.content)}
                  </div>
                </section>
              );

            case 'pricing': {
              const plans = Array.isArray(block.plans)
                ? (block.plans as Array<Record<string, unknown>>)
                : [];
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader eyebrow="Pricing" heading={heading} />
                  <div className="rv-pricing-grid">
                    {plans.map((plan, i) => {
                      const isFeatured = plans.length === 3 && i === 1;
                      const featureLines =
                        typeof plan.features === 'string'
                          ? plan.features
                              .split('\\n')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          : [];
                      return (
                        <div
                          key={i}
                          className={\`rv-pricing-card\${isFeatured ? ' rv-pricing-featured' : ''}\`}
                        >
                          <div className="rv-pricing-top">
                            <h3 className="rv-pricing-name">{String(plan.name ?? '')}</h3>
                            {isFeatured ? (
                              <span className="rv-pricing-pill">Most Popular</span>
                            ) : null}
                          </div>
                          <div className="rv-pricing-price">
                            {String(plan.price ?? '')}
                          </div>
                          <div className="rv-pricing-divider" />
                          {featureLines.length > 0 ? (
                            <ul className="rv-pricing-features">
                              {featureLines.map((line, li) => (
                                <li key={li}>
                                  <span className="rv-check" aria-hidden="true">✓</span>
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {typeof plan.ctaUrl === 'string' && plan.ctaUrl.trim() ? (
                            <div className="rv-pricing-cta">
                              <Link
                                href={safeHref(plan.ctaUrl)}
                                className={\`\${isFeatured ? 'rv-btn' : 'rv-btn-outline'} rv-btn-block rv-btn-lg\`}
                              >
                                {String(plan.ctaLabel || 'Choose Plan')}
                              </Link>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            }

            case 'posts': {
              const limitNum = Number(block.limit ?? 6);
              const slice = posts.slice(
                0,
                Number.isFinite(limitNum) && limitNum > 0 ? limitNum : 6,
              );
              if (slice.length === 0) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader eyebrow="Editorial" heading={heading} />
                  <div className="rv-posts-grid">
                    {slice.map((post) => {
                      const postSlug = encodeURIComponent(
                        String(post.slug ?? post.id ?? ''),
                      );
                      const cover =
                        post.coverImage && typeof post.coverImage === 'object'
                          ? (post.coverImage as { url?: string; alt?: string })
                          : null;
                      const coverUrl = cover?.url ? safeMediaUrl(cover.url) : null;
                      return (
                        <Link
                          key={String(post.id ?? postSlug)}
                          href={\`/posts/\${postSlug}\`}
                          className="rv-post-card"
                        >
                          {coverUrl ? (
                            <div className="rv-post-cover">
                              <img
                                src={coverUrl}
                                alt={String(cover?.alt ?? post.title ?? '')}
                              />
                            </div>
                          ) : null}
                          <div className="rv-post-body">
                            <div className="rv-post-slug">
                              /{String(post.slug ?? '')}
                            </div>
                            <h3 className="rv-post-title">
                              {String(post.title ?? 'Untitled')}
                            </h3>
                            {typeof post.excerpt === 'string' && post.excerpt.trim() ? (
                              <p className="rv-post-excerpt">{post.excerpt}</p>
                            ) : null}
                            <div className="rv-post-more">Read article →</div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            }

            case 'gallery': {
              const rawItems = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              const items: GalleryItem[] = rawItems
                .map((it) => ({
                  imageUrl: typeof it.imageUrl === 'string' ? it.imageUrl.trim() : '',
                  caption:
                    typeof it.caption === 'string' && it.caption.trim()
                      ? it.caption.trim()
                      : undefined,
                  alt:
                    typeof it.alt === 'string' && it.alt.trim()
                      ? it.alt.trim()
                      : undefined,
                }))
                .filter((it) => Boolean(it.imageUrl));
              if (items.length === 0) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              const colsRaw = Number(block.columns ?? 3);
              const columns: 2 | 3 | 4 = colsRaw === 2 ? 2 : colsRaw === 4 ? 4 : 3;
              return (
                <section id={sectionId} className="rv-section-block rv-section-space">
                  <SectionHeader eyebrow="Gallery" heading={heading} />
                  <GalleryLightbox items={items} columns={columns} />
                </section>
              );
            }

            case 'faq': {
              const items = Array.isArray(block.items)
                ? (block.items as Array<Record<string, unknown>>)
                : [];
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              const faqHeadingId = heading ? \`faq-heading-\${idx}\` : undefined;
              return (
                <section
                  id={sectionId}
                  aria-labelledby={faqHeadingId}
                  aria-label={faqHeadingId ? undefined : 'Frequently Asked Questions'}
                  className="rv-faq-wrap rv-section-block rv-section-space"
                >
                  <SectionHeader
                    eyebrow="Questions"
                    heading={heading}
                    headingId={faqHeadingId}
                  />
                  <div className="rv-faq-list">
                    {items.map((item, i) => (
                      <details key={i} className="rv-faq-details">
                        <summary>
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 16 16"
                            className="rv-faq-chevron"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M6 3.5L10.5 8L6 12.5" />
                          </svg>
                          <span>{String(item.question ?? '')}</span>
                        </summary>
                        <div className="rv-faq-answer">
                          {String(item.answer ?? '')}
                        </div>
                      </details>
                    ))}
                  </div>
                </section>
              );
            }

            case 'form': {
              const slug =
                typeof block.formSlug === 'string' ? block.formSlug.trim() : '';
              if (!slug) return null;
              const heading =
                typeof block.heading === 'string' && block.heading.trim()
                  ? block.heading.trim()
                  : undefined;
              return (
                <section
                  id={sectionId}
                  className="rv-form-wrap rv-section-block rv-section-space"
                >
                  <SectionHeader eyebrow="Contact" heading={heading} />
                  <DynamicFormEmbed formSlug={slug} />
                </section>
              );
            }

            case 'cta': {
              const description = String(block.description ?? block.body ?? '').trim();
              const buttonUrl =
                typeof block.buttonUrl === 'string' ? block.buttonUrl.trim() : '';
              return (
                <section id={sectionId} className="rv-cta-banner rv-section-block">
                  <div className="rv-cta-inner">
                    <div className="rv-cta-eyebrow">Ready to ship</div>
                    <h2 className="rv-cta-heading">
                      {String(block.heading ?? 'Ready to launch?')}
                    </h2>
                    {description ? <p className="rv-cta-desc">{description}</p> : null}
                    {buttonUrl ? (
                      <div className="rv-cta-actions">
                        <Link href={safeHref(buttonUrl)} className="rv-btn rv-btn-lg">
                          <span>{String(block.buttonLabel || 'Get Started')}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    ) : null}
                  </div>
                </section>
              );
            }

            default:
              return null;
          }
        })();
        if (!content) return null;
        return (
          <div key={key} {...rvcmsBlockProps('sections', idx, block.blockType)}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
`;
}

function buildThemedLandingBlocks(): string {
  return `import type { ResolvedSiteTheme } from '@rvcms/core';
import {
  RVCMSBlockRenderer,
  type RVCMSBlockComponentOverrides,
} from '@rvcms/next/themes';

/**
 * Override any of the 12 built-in page section blocks here for Level-2 theme customization.
 * Example: hero: ({ block }) => <MyCustomHero {...block} />
 */
const blockOverrides: RVCMSBlockComponentOverrides = {};

export function LandingBlocks({
  sections,
  theme,
  posts = [],
}: {
  sections: unknown;
  theme: ResolvedSiteTheme;
  posts?: Array<Record<string, unknown>>;
}) {
  return (
    <RVCMSBlockRenderer
      blocks={sections}
      theme={theme}
      posts={posts}
      components={blockOverrides}
    />
  );
}
`;
}

function buildLandingHomePage(): string {
  return `import { RVCMSThemeShell, resolveSiteThemeForRequest } from '@rvcms/next/themes';
import { cookies } from 'next/headers';
import { getCMS } from '@/cms/rvcms.config';
import { LandingBlocks } from '@/components/landing-blocks';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ rvcms_theme?: string }>;
}) {
  const sp = await searchParams;
  const cookieStore = await cookies();
  const cms = await getCMS();
  const settings = await cms.getGlobal('site_settings', {
    req: { user: null, overrideAccess: true },
  });
  const siteName = String(settings.siteName ?? 'rvcms Landing');
  const tagline = String(settings.tagline ?? 'Modular landing pages powered by rvcms.');
  const homeSlug = String(settings.homePageSlug ?? 'home').trim() || 'home';
  const headerCtaLabel = String(settings.headerCtaLabel ?? 'Open Admin').trim();
  const headerCtaUrl = String(settings.headerCtaUrl ?? '/admin').trim();
  const footerText = String(
    settings.footerText ?? 'Built with rvcms — database-agnostic headless CMS for Next.js.',
  );

  const [pagesRes, postsRes] = await Promise.all([
    cms.find(
      'pages',
      {
        where: {
          and: [
            { slug: { equals: homeSlug } },
            { status: { equals: 'published' } },
          ],
        },
        limit: 1,
      },
      { req: { user: null } },
    ),
    cms.find(
      'posts',
      {
        status: 'published',
        sort: '-createdAt',
        limit: 12,
        populate: ['coverImage'],
      },
      { req: { user: null } },
    ),
  ]);
  const homePage = pagesRes.docs[0];
  const theme = await resolveSiteThemeForRequest(cms, {
    searchParams: sp,
    cookieHeader: cookieStore.toString(),
    pageThemeOverride:
      typeof homePage?.themeOverride === 'string'
        ? homePage.themeOverride
        : undefined,
  });

  return (
    <RVCMSThemeShell
      theme={theme}
      siteName={siteName}
      tagline={tagline}
      headerCtaLabel={headerCtaLabel ? \`\${headerCtaLabel} →\` : undefined}
      headerCtaUrl={headerCtaUrl}
      footerText={footerText}
      enableVisualEditing={false}
    >
      {homePage ? (
        <LandingBlocks sections={homePage.sections} theme={theme} posts={postsRes.docs} />
      ) : (
        <section className="rv-hero">
          <div className="rv-hero-inner">
            <span className="rv-badge">
              <span className="rv-badge-dot" aria-hidden="true" />
              <span>6 Built-in Themes · 12 Blocks</span>
            </span>
            <h1 className="rv-hero-title">{siteName}</h1>
            <p className="rv-hero-subtitle">
              {tagline} Create and publish a Page with slug <code>{homeSlug}</code>{' '}
              inside /admin, or switch themes in /admin/themes.
            </p>
            <div className="rv-hero-actions">
              <a href="/admin" className="rv-btn rv-btn-lg">
                Build Homepage →
              </a>
            </div>
          </div>
        </section>
      )}
    </RVCMSThemeShell>
  );
}
`;
}

function buildLandingSlugPage(): string {
  return `import { RVCMSThemeShell, resolveSiteThemeForRequest } from '@rvcms/next/themes';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { getCMS } from '@/cms/rvcms.config';
import { LandingBlocks } from '@/components/landing-blocks';

export const dynamic = 'force-dynamic';

export default async function DynamicPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ rvcms_theme?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const cookieStore = await cookies();
  const cms = await getCMS();
  const [settings, res, postsRes] = await Promise.all([
    cms.getGlobal('site_settings', { req: { user: null, overrideAccess: true } }),
    cms.find(
      'pages',
      {
        where: {
          and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
      },
      { req: { user: null } },
    ),
    cms.find(
      'posts',
      {
        status: 'published',
        sort: '-createdAt',
        limit: 12,
        populate: ['coverImage'],
      },
      { req: { user: null } },
    ),
  ]);

  const page = res.docs[0];
  if (!page) notFound();

  const theme = await resolveSiteThemeForRequest(cms, {
    searchParams: sp,
    cookieHeader: cookieStore.toString(),
    pageThemeOverride:
      typeof page.themeOverride === 'string' ? page.themeOverride : undefined,
  });

  const siteName = String(settings.siteName ?? 'rvcms Landing');
  const tagline = String(settings.tagline ?? 'Modular landing pages powered by rvcms.');
  const footerText = String(
    settings.footerText ?? 'Built with rvcms — database-agnostic headless CMS for Next.js.',
  );

  return (
    <RVCMSThemeShell
      theme={theme}
      siteName={siteName}
      tagline={tagline}
      headerCtaLabel="Edit in Admin →"
      headerCtaUrl="/admin"
      footerText={footerText}
      enableVisualEditing={false}
    >
      <LandingBlocks sections={page.sections} theme={theme} posts={postsRes.docs} />
    </RVCMSThemeShell>
  );
}
`;
}

export function generateProjectFiles(
  opts: ResolvedScaffoldOptions,
): Record<string, string> {
  const files: Record<string, string> = {
    'package.json': buildPackageJson(opts),
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          lib: ['dom', 'dom.iterable', 'esnext'],
          allowJs: true,
          skipLibCheck: true,
          strict: true,
          noEmit: true,
          esModuleInterop: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          resolveJsonModule: true,
          isolatedModules: true,
          jsx: 'react-jsx',
          incremental: true,
          plugins: [{ name: 'next' }],
          paths: { '@/*': ['./src/*'] },
        },
        include: ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
        exclude: ['node_modules'],
      },
      null,
      2,
    )}\n`,
    'next.config.ts': `import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,${opts.db === 'mysql' ? `\n  serverExternalPackages: ['mysql2'],` : ''}
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
`,
    '.gitignore': `node_modules
.next
out
dist
*.db
*.sqlite
*.sqlite-journal
uploads
.env
.env.*
!.env.example
next-env.d.ts
*.tsbuildinfo
.DS_Store
`,
    '.env.example': buildEnvExample(opts),
    'README.md': `# ${opts.projectName}

Bootstrapped with [\`create-rvcms\`](https://github.com/ricko-v/rvcms) (\`${opts.template}\` template · \`${opts.db}\` DB · \`${opts.storage}\` storage · \`${opts.email}\` email).

## Getting Started

\`\`\`bash
${opts.packageManager} install
${opts.packageManager} run cms:sync
${opts.packageManager} run cms:seed
${opts.packageManager} run dev
\`\`\`

Open:
- http://localhost:3000 — Public site
- http://localhost:3000/admin — rvcms Admin UI
- http://localhost:3000/api/cms/health — Health check
`,
    'src/cms/rvcms.config.ts': buildRvcmsConfig(opts),
    'src/app/api/cms/[...slug]/route.ts': `import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS);
`,
    'src/app/api/cms/draft/enable/route.ts': `import { sanitizeRelativeRedirect } from '@rvcms/core';
import { extractCredentials } from '@rvcms/next/api';
import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRelativeRedirect(url.searchParams.get('redirect'));

  const cms = await getCMS();
  const credentials = extractCredentials(request, cms.config.auth.cookieName);
  const reqCtx = await cms.auth.resolveRequestContext(credentials);

  if (!reqCtx.user) {
    return NextResponse.redirect(new URL('/admin', url.origin));
  }

  const dm = await draftMode();
  dm.enable();

  return NextResponse.redirect(new URL(redirectPath, url.origin));
}
`,
    'src/app/api/cms/draft/disable/route.ts': `import { sanitizeRelativeRedirect } from '@rvcms/core';
import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRelativeRedirect(url.searchParams.get('redirect'));

  const dm = await draftMode();
  dm.disable();

  return NextResponse.redirect(new URL(redirectPath, url.origin));
}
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
    'src/app/layout.tsx': `import type { Metadata } from 'next';
import { Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { CSSProperties, ReactNode } from 'react';
${opts.template !== 'minimal' ? "import '@rvcms/next/themes.css';\n" : ''}${opts.template === 'landing' ? "import { VisualEditingBridge } from '@rvcms/next/visual-editing';\n" : ''}import { getCMS } from '@/cms/rvcms.config';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-rvcms-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-rvcms-mono',
  display: 'swap',
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-rvcms-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: '${opts.projectName}',
  description: 'Powered by rvcms + Next.js',
};

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function safeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  let accent = '#0f766e';
  let bg = '#f6f1e9';

  try {
    const cms = await getCMS();
    const theme = await cms.getResolvedSiteTheme();
    accent = safeHex(theme.tokens.accent, accent);
    bg = safeHex(theme.tokens.canvas, bg);
  } catch {
    // Fallback to default palette if database is not yet initialized (e.g. static build).
  }

  return (
    <html
      lang="en"
      className={\`\${plusJakarta.variable} \${jetbrainsMono.variable} \${instrumentSerif.variable}\`}
      style={{ '--accent': accent, '--site-accent': accent, '--bg': bg } as CSSProperties}
    >
      <body>
        ${opts.template === 'landing' ? '<VisualEditingBridge accentColor={accent} />\n        ' : ''}{children}
      </body>
    </html>
  );
}
`,
    'src/app/globals.css': buildGlobalsCss(),
  };

  if (opts.template === 'minimal') {
    files['src/app/page.tsx'] = buildMinimalHomePage();
  } else if (opts.template === 'blog') {
    files['src/app/page.tsx'] = buildBlogHomePage();
    files['src/app/posts/[slug]/page.tsx'] = buildBlogPostPage();
  } else {
    files['src/components/landing-blocks.tsx'] = buildThemedLandingBlocks();
    files['src/app/page.tsx'] = buildLandingHomePage();
    files['src/app/[slug]/page.tsx'] = buildLandingSlugPage();
    files['src/app/posts/[slug]/page.tsx'] = buildBlogPostPage();
  }

  return files;
}
