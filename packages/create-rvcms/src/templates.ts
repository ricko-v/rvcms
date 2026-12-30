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
    '@rvcms/core': '^0.2.0',
    '@rvcms/next': '^0.2.0',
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
          field.text('accentColor', {
            defaultValue: '#0f766e',
            admin: { component: 'color' },
          }),
          field.text('backgroundColor', {
            defaultValue: '#f6f3ee',
            admin: { component: 'color' },
          }),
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
          field.text('accentColor', {
            defaultValue: '#0f766e',
            admin: { component: 'color' },
          }),
          field.text('backgroundColor', {
            defaultValue: '#f6f3ee',
            admin: { component: 'color' },
          }),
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
          field.blocks('sections', {
            label: 'Page Sections',
            blocks: [
              {
                type: 'hero',
                label: 'Hero',
                fields: [
                  field.text('badge'),
                  field.text('heading', { required: true }),
                  field.textarea('subheading', { rows: 3 }),
                  field.text('ctaLabel'),
                  field.text('ctaUrl'),
                ],
              },
              {
                type: 'features',
                label: 'Features Grid',
                fields: [
                  field.text('heading', { required: true }),
                  field.array('items', {
                    fields: [
                      field.text('title', { required: true }),
                      field.textarea('description', { rows: 2 }),
                    ],
                  }),
                ],
              },
              {
                type: 'faq',
                label: 'FAQ',
                fields: [
                  field.text('heading', { required: true }),
                  field.array('items', {
                    fields: [
                      field.text('question', { required: true }),
                      field.textarea('answer', { rows: 2 }),
                    ],
                  }),
                ],
              },
              {
                type: 'cta',
                label: 'Call to Action',
                fields: [
                  field.text('heading', { required: true }),
                  field.textarea('body', { rows: 2 }),
                  field.text('buttonLabel'),
                  field.text('buttonUrl'),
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
          field.text('accentColor', {
            defaultValue: '#0f766e',
            admin: { component: 'color' },
          }),
          field.text('backgroundColor', {
            defaultValue: '#f6f3ee',
            admin: { component: 'color' },
          }),
          field.text('homePageSlug', { defaultValue: 'home' }),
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
  --bg: #f6f3ee;
  --surface: #ffffff;
  --ink: #181512;
  --muted: #57534e;
  --border: #dfd8cc;
  --accent: #0f766e;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.6;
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

.rv-card a:not(.rv-btn) {
  color: var(--accent);
}

.rv-link {
  color: var(--accent);
  font-weight: 600;
}

.rv-container {
  max-width: 960px;
  margin: 0 auto;
  padding: 2.5rem 1.25rem;
}

.rv-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--border);
  margin-bottom: 2.5rem;
}

.rv-brand {
  font-weight: 700;
  font-size: 1.125rem;
  text-decoration: none;
}

.rv-btn {
  display: inline-block;
  background: var(--accent);
  color: #fff;
  text-decoration: none;
  padding: 0.55rem 1rem;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
}

.rv-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 0.85rem;
  padding: 1.5rem;
  margin-bottom: 1rem;
}

.rv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.rv-badge {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
}

.rv-muted {
  color: var(--muted);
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
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
}

function extractText(node: TipTapNode | undefined): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  return (node.content ?? []).map(extractText).join('');
}

function renderRichText(doc: unknown) {
  if (!doc || typeof doc !== 'object') return null;
  const root = doc as TipTapNode;
  if (!Array.isArray(root.content)) return null;
  return root.content.map((block, idx) => {
    const text = extractText(block);
    if (block.type === 'heading') {
      return <h2 key={idx}>{text}</h2>;
    }
    return <p key={idx}>{text}</p>;
  });
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cms = await getCMS();
  const res = await cms.find(
    'posts',
    {
      where: {
        and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }],
      },
      limit: 1,
    },
    { req: { user: null } },
  );

  const post = res.docs[0];
  if (!post) notFound();

  return (
    <main className="rv-container">
      <header className="rv-header">
        <Link href="/" className="rv-brand">← Back to Blog</Link>
        <Link href="/admin" className="rv-btn">Edit in Admin</Link>
      </header>
      <article className="rv-card">
        <h1>{String(post.title ?? 'Untitled')}</h1>
        {typeof post.readingTimeMinutes === 'number' && post.readingTimeMinutes > 0 ? (
          <p className="rv-muted" style={{ fontSize: '0.85rem', marginTop: '-0.25rem' }}>
            {post.readingTimeMinutes} min read
          </p>
        ) : null}
        {post.excerpt ? <p className="rv-muted">{String(post.excerpt)}</p> : null}
        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1.5rem 0' }} />
        <div>{renderRichText(post.content)}</div>
      </article>
    </main>
  );
}
`;
}

function buildLandingRenderer(): string {
  return `import { rvcmsBlockProps } from '@rvcms/next';
import Link from 'next/link';

interface BlockData {
  blockType?: string;
  badge?: string;
  heading?: string;
  subheading?: string;
  body?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  items?: Array<{ title?: string; description?: string; question?: string; answer?: string }>;
}

function safeHref(raw: string | undefined): string {
  if (!raw) return '/admin';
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
  return '/admin';
}

export function LandingBlocks({ sections }: { sections: unknown }) {
  const blocks = Array.isArray(sections) ? (sections as BlockData[]) : [];
  if (blocks.length === 0) return null;

  return (
    <>
      {blocks.map((block, i) => {
        const content = (() => {
          switch (block.blockType) {
            case 'hero':
              return (
                <section className="rv-card" style={{ padding: '3rem 2rem' }}>
                  {block.badge ? <span className="rv-badge">{block.badge}</span> : null}
                  <h1 style={{ fontSize: '2.25rem', margin: '0.75rem 0' }}>
                    {block.heading ?? 'Build faster with rvcms'}
                  </h1>
                  {block.subheading ? (
                    <p className="rv-muted" style={{ maxWidth: 640 }}>{block.subheading}</p>
                  ) : null}
                  {block.ctaLabel ? (
                    <div style={{ marginTop: '1.25rem' }}>
                      <Link href={safeHref(block.ctaUrl)} className="rv-btn">
                        {block.ctaLabel}
                      </Link>
                    </div>
                  ) : null}
                </section>
              );
            case 'features':
              return (
                <section className="rv-card">
                  <h2>{block.heading ?? 'Features'}</h2>
                  <div className="rv-grid">
                    {(block.items ?? []).map((item, j) => (
                      <div key={j} style={{ border: '1px solid var(--border)', borderRadius: '0.6rem', padding: '1rem' }}>
                        <h3 style={{ marginTop: 0 }}>{item.title ?? ''}</h3>
                        <p className="rv-muted" style={{ marginBottom: 0 }}>{item.description ?? ''}</p>
                      </div>
                    ))}
                  </div>
                </section>
              );
            case 'faq':
              return (
                <section className="rv-card">
                  <h2>{block.heading ?? 'FAQ'}</h2>
                  {(block.items ?? []).map((item, j) => (
                    <details key={j} style={{ borderTop: '1px solid var(--border)', padding: '0.75rem 0' }}>
                      <summary style={{ fontWeight: 600, cursor: 'pointer' }}>
                        {item.question ?? ''}
                      </summary>
                      <p className="rv-muted">{item.answer ?? ''}</p>
                    </details>
                  ))}
                </section>
              );
            case 'cta':
              return (
                <section className="rv-card" style={{ textAlign: 'center' }}>
                  <h2>{block.heading ?? 'Ready to launch?'}</h2>
                  {block.body ? <p className="rv-muted">{block.body}</p> : null}
                  {block.buttonLabel ? (
                    <Link href={safeHref(block.buttonUrl)} className="rv-btn">
                      {block.buttonLabel}
                    </Link>
                  ) : null}
                </section>
              );
            default:
              return null;
          }
        })();
        if (!content) return null;
        return (
          <div key={i} {...rvcmsBlockProps('sections', i, block.blockType)}>
            {content}
          </div>
        );
      })}
    </>
  );
}
`;
}

function buildLandingHomePage(): string {
  return `import Link from 'next/link';
import { getCMS } from '@/cms/rvcms.config';
import { LandingBlocks } from '@/components/landing-blocks';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const cms = await getCMS();
  const settings = await cms.getGlobal('site_settings', {
    req: { user: null, overrideAccess: true },
  });
  const siteName = String(settings.siteName ?? 'rvcms Landing');
  const tagline = String(settings.tagline ?? 'Modular landing pages powered by rvcms.');
  const homeSlug = String(settings.homePageSlug ?? 'home').trim() || 'home';

  const pagesRes = await cms.find(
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
  );
  const homePage = pagesRes.docs[0];

  return (
    <main className="rv-container">
      <header className="rv-header">
        <Link href="/" className="rv-brand">{siteName}</Link>
        <Link href="/admin" className="rv-btn">Open Admin →</Link>
      </header>

      {homePage ? (
        <LandingBlocks sections={homePage.sections} />
      ) : (
        <section className="rv-card" style={{ padding: '3rem 2rem' }}>
          <span className="rv-badge">Modular Landing Template</span>
          <h1>{siteName}</h1>
          <p className="rv-muted">{tagline}</p>
          <p className="rv-muted">
            Create and publish a Page with slug <code>{homeSlug}</code> inside{' '}
            <Link href="/admin">/admin</Link> to customize this homepage with modular blocks.
          </p>
          <Link href="/admin" className="rv-btn">Build Homepage →</Link>
        </section>
      )}
    </main>
  );
}
`;
}

function buildLandingSlugPage(): string {
  return `import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCMS } from '@/cms/rvcms.config';
import { LandingBlocks } from '@/components/landing-blocks';

export const dynamic = 'force-dynamic';

export default async function DynamicPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cms = await getCMS();
  const res = await cms.find(
    'pages',
    {
      where: {
        and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }],
      },
      limit: 1,
    },
    { req: { user: null } },
  );

  const page = res.docs[0];
  if (!page) notFound();

  return (
    <main className="rv-container">
      <header className="rv-header">
        <Link href="/" className="rv-brand">← Home</Link>
        <Link href="/admin" className="rv-btn">Edit in Admin</Link>
      </header>
      <LandingBlocks sections={page.sections} />
    </main>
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
  poweredByHeader: false,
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
import type { CSSProperties, ReactNode } from 'react';
${opts.template === 'landing' ? "import { VisualEditingBridge } from '@rvcms/next/visual-editing';\n" : ''}import { getCMS } from '@/cms/rvcms.config';
import './globals.css';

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
  let bg = '#f6f3ee';

  try {
    const cms = await getCMS();
    const settings = await cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
    });
    accent = safeHex(settings.accentColor, accent);
    bg = safeHex(settings.backgroundColor, bg);
  } catch {
    // Fallback to default palette if database is not yet initialized (e.g. static build).
  }

  return (
    <html
      lang="en"
      style={{ '--accent': accent, '--bg': bg } as CSSProperties}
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
    files['src/components/landing-blocks.tsx'] = buildLandingRenderer();
    files['src/app/page.tsx'] = buildLandingHomePage();
    files['src/app/[slug]/page.tsx'] = buildLandingSlugPage();
  }

  return files;
}
