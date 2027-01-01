export const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

export function withBase(path: string): string {
  if (!path.startsWith('/')) return path;
  if (path === '/') return BASE_PREFIX ? `${BASE_PREFIX}/` : '/';
  return `${BASE_PREFIX}${path}`;
}

export interface DocMeta {
  slug: string;
  title: string;
  group: 'Start Here' | 'Core Concepts' | 'Reference & Studio' | 'Production';
  order: number;
  description: string;
  href: string;
}

export const DOC_CATALOG: DocMeta[] = [
  {
    slug: 'getting-started',
    title: 'Getting Started',
    group: 'Start Here',
    order: 1,
    description:
      'Run the monorepo demo and integrate rvcms into any Next.js App Router app.',
    href: '/docs/getting-started',
  },
  {
    slug: 'schema-and-fields',
    title: 'Schema & Fields',
    group: 'Core Concepts',
    order: 2,
    description:
      'Collections, globals, all 13 field types, i18n, scheduling, hooks, and CLI.',
    href: '/docs/schema-and-fields',
  },
  {
    slug: 'adapters',
    title: 'Adapters',
    group: 'Core Concepts',
    order: 3,
    description:
      'SQLite, PostgreSQL, Local storage, S3/R2/MinIO, SMTP, and custom adapters.',
    href: '/docs/adapters',
  },
  {
    slug: 'plugins',
    title: 'Plugin System',
    group: 'Core Concepts',
    order: 4,
    description:
      'Extend schemas, lifecycle hooks, custom REST routes, and built-in SEO & reading-time plugins.',
    href: '/docs/plugins',
  },
  {
    slug: 'themes',
    title: 'Site Themes',
    group: 'Core Concepts',
    order: 5,
    description:
      'WordPress-style public site theme gallery, 6 built-in themes, live preview, customizer, and defineTheme().',
    href: '/docs/themes',
  },
  {
    slug: 'api-and-security',
    title: 'API & Security',
    group: 'Reference & Studio',
    order: 6,
    description:
      'Local API, @rvcms/client SDK, REST reference, Sessions & 2FA TOTP, RBAC, rate limiting, and webhooks.',
    href: '/docs/api-and-security',
  },
  {
    slug: 'admin-ui-and-theming',
    title: 'Admin UI & Theming',
    group: 'Reference & Studio',
    order: 7,
    description:
      'DB-persisted Ant Design v6 + Tailwind v4 theming, all admin views, Brand Identity Studio, and custom fields.',
    href: '/docs/admin-ui-and-theming',
  },
  {
    slug: 'deployment',
    title: 'Deployment',
    group: 'Production',
    order: 8,
    description:
      'Environment variables, Vercel + Postgres + R2, Docker Compose, and production checklist.',
    href: '/docs/deployment',
  },
];

export const DOC_GROUPS: Array<{
  label: DocMeta['group'];
  items: DocMeta[];
}> = [
  'Start Here',
  'Core Concepts',
  'Reference & Studio',
  'Production',
].map((group) => ({
  label: group as DocMeta['group'],
  items: DOC_CATALOG.filter((d) => d.group === group).sort(
    (a, b) => a.order - b.order,
  ),
}));

export function normalizeDocSlug(id: string): string {
  return id.replace(/\.md$/i, '');
}

export function getDocMeta(slug: string): DocMeta | undefined {
  return DOC_CATALOG.find((d) => d.slug === slug);
}

export function getPrevNext(slug: string): {
  prev: DocMeta | null;
  next: DocMeta | null;
} {
  const idx = DOC_CATALOG.findIndex((d) => d.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? DOC_CATALOG[idx - 1]! : null,
    next: idx < DOC_CATALOG.length - 1 ? DOC_CATALOG[idx + 1]! : null,
  };
}

export const WORKSPACE_PACKAGES = [
  {
    name: '@rvcms/core',
    role: 'Core Engine',
    summary: 'Schema, Zod v4, Query AST, RBAC, Auth/TOTP, analytics, forms, redirects, backup, OpenAPI.',
  },
  {
    name: '@rvcms/db-sqlite',
    role: 'Database',
    summary: 'SQLite / LibSQL / Turso adapter powered by Drizzle ORM.',
  },
  {
    name: '@rvcms/db-postgres',
    role: 'Database',
    summary: 'PostgreSQL / Neon / Supabase / PGlite adapter with native JSONB & TIMESTAMPTZ.',
  },
  {
    name: '@rvcms/db-mysql',
    role: 'Database',
    summary: 'MySQL 8/9 & MariaDB adapter powered by Drizzle ORM and mysql2.',
  },
  {
    name: '@rvcms/storage-local',
    role: 'Storage',
    summary: 'Local filesystem adapter with path-traversal protection.',
  },
  {
    name: '@rvcms/storage-s3',
    role: 'Storage',
    summary: 'AWS S3, Cloudflare R2, and MinIO adapter with SigV4 presigned uploads.',
  },
  {
    name: '@rvcms/email-smtp',
    role: 'Email',
    summary: 'SMTP email delivery adapter powered by Nodemailer.',
  },
  {
    name: '@rvcms/next',
    role: 'Framework & UI',
    summary: 'Local API, REST route handlers, redirect proxy, SEO feeds, and Admin UI.',
  },
  {
    name: '@rvcms/client',
    role: 'Headless SDK',
    summary: 'Zero-dependency isomorphic TypeScript SDK built on pure Web fetch.',
  },
  {
    name: '@rvcms/cli',
    role: 'Tooling',
    summary: 'CLI for init, schema:check, generate:types, db:sync, and seed.',
  },
  {
    name: 'create-rvcms',
    role: 'Scaffolder',
    summary: 'Zero-dependency interactive arrow-key wizard for the modular landing starter.',
  },
];
