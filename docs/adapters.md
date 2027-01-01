# Adapters

Every infrastructure dependency in `rvcms` is decoupled behind a TypeScript adapter interface in `@rvcms/core`.

## Database Adapters (`DatabaseAdapter`)

### SQLite / LibSQL (`@rvcms/db-sqlite`)

Uses Drizzle ORM with `@libsql/client`. Works with local SQLite files, `:memory:`, and remote Turso / LibSQL instances.

```ts
import { sqliteAdapter } from '@rvcms/db-sqlite';

const db = sqliteAdapter({
  url: process.env.SQLITE_URL ?? 'file:./rvcms.db',
  authToken: process.env.LIBSQL_AUTH_TOKEN, // optional (Turso)
  tablePrefix: 'rv_',                        // optional (default 'rv_')
});
```

### PostgreSQL (`@rvcms/db-postgres`)

Uses Drizzle ORM with `pg` (node-postgres). Uses native `JSONB`, `TIMESTAMPTZ`, `BOOLEAN`, `ILIKE`, `@>`, and `#>>`.

```ts
import { postgresAdapter } from '@rvcms/db-postgres';

const db = postgresAdapter({
  connectionString: process.env.DATABASE_URL,
  tablePrefix: 'rv_',
});
```

You can also inject an existing `pool` or Drizzle `drizzle` instance (for PGlite, Neon serverless, or custom pooling):

```ts
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { postgresAdapter } from '@rvcms/db-postgres';

const pglite = new PGlite();
const db = postgresAdapter({
  drizzle: drizzle(pglite),
  close: () => pglite.close(),
});
```

### MySQL / MariaDB (`@rvcms/db-mysql`)

Uses Drizzle ORM with `mysql2/promise`. Works with MySQL 8+, MariaDB, PlanetScale, TiDB, and AWS RDS/Aurora. Uses native `JSON`, `DATETIME(3)`, `TINYINT(1)`, `VARCHAR(191)` primary keys, `VARCHAR(255)` for unique/indexed strings, `LONGTEXT` for unindexed text, and `InnoDB` (`utf8mb4_unicode_ci`).

```ts
import { mysqlAdapter } from '@rvcms/db-mysql';

const db = mysqlAdapter({
  uri: process.env.DATABASE_URL, // or connectionString alias
  tablePrefix: 'rv_',
});
```

You can also inject an existing `mysql2/promise` `pool` or custom Drizzle `drizzle` instance. Run the official contract suite against a live MySQL instance with:

```bash
MYSQL_TEST_URL=mysql://root:root@localhost:3306/rvcms_test pnpm --filter @rvcms/db-mysql test
```

### Additive Schema Sync

On `cms.init()` (or `rvcms db:sync`), both SQL adapters run additive schema synchronization:

- Creates missing collection tables (`rv_<slug>`) and `rv_globals`.
- Inspects existing columns (`PRAGMA table_info` / `information_schema.columns`) and runs `ALTER TABLE ... ADD COLUMN` for newly declared fields without dropping existing data.
- Creates indexes and `UNIQUE` indexes (`idx_<table>_<col>`).

### In-Memory (`MemoryDatabaseAdapter`)

Exported from `@rvcms/core` for fast unit tests with full transaction rollback:

```ts
import { MemoryDatabaseAdapter } from '@rvcms/core';

const db = new MemoryDatabaseAdapter();
```

### Writing a Custom Database Adapter

Implement `DatabaseAdapter` from `@rvcms/core` and verify behavior with the built-in runner-agnostic contract test suite from `@rvcms/core/testing`:

```ts
import { runDatabaseAdapterContractTests } from '@rvcms/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { myAdapter } from '../src/index.js';

runDatabaseAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'MyDatabaseAdapter',
  async () => ({
    adapter: myAdapter({ ... }),
    cleanup: async () => { /* optional teardown */ },
  }),
);
```

---

## Storage Adapters (`StorageAdapter`)

### Local Filesystem (`@rvcms/storage-local`)

Ideal for local development and single-server deployments. Enforces strict path containment to block traversal attacks and exposes Web `ReadableStream` for `/api/cms/media/file/<key>`.

```ts
import { localStorageAdapter } from '@rvcms/storage-local';

const storage = localStorageAdapter({
  directory: './uploads',
  publicUrlBase: '/api/cms/media/file',
});
```

### S3-Compatible (`@rvcms/storage-s3`)

Supports AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces, and Backblaze B2 with SigV4 presigned browser uploads (`requestChecksumCalculation: 'WHEN_REQUIRED'` for R2/MinIO compatibility).

```ts
import {
  minioStorageAdapter,
  r2StorageAdapter,
  s3StorageAdapter,
} from '@rvcms/storage-s3';

// AWS S3 or generic S3-compatible endpoint
const s3 = s3StorageAdapter({
  bucket: process.env.S3_BUCKET!,
  region: process.env.S3_REGION ?? 'us-east-1',
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  },
  publicUrlBase: process.env.S3_PUBLIC_URL,
  keyPrefix: 'media',
});

// Cloudflare R2 helper
const r2 = r2StorageAdapter({
  accountId: process.env.R2_ACCOUNT_ID!,
  bucket: process.env.S3_BUCKET!,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  },
  publicUrlBase: process.env.S3_PUBLIC_URL,
});

// MinIO helper
const minio = minioStorageAdapter({
  endpoint: 'http://localhost:9000',
  bucket: 'rvcms',
  credentials: {
    accessKeyId: 'minioadmin',
    secretAccessKey: 'minioadmin',
  },
});
```

#### S3 / R2 Bucket CORS Policy (Required for Browser Presigned Uploads)

```json
[
  {
    "AllowedOrigins": ["https://your-domain.com", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### Custom Storage Adapter Testing

Use `runStorageAdapterContractTests` from `@rvcms/core/testing` to validate custom storage adapters.

---

## Email Adapters (`EmailAdapter`)

### Console Adapter (Development)

Built into `@rvcms/core`. Logs rendered emails to stdout and records sent messages in memory (`adapter.sent`) for tests:

```ts
import { consoleEmailAdapter } from '@rvcms/core';

const email = consoleEmailAdapter({
  defaultFrom: 'rvcms <noreply@rvcms.local>',
  silent: false,
});
```

### SMTP Adapter (`@rvcms/email-smtp`)

Powered by Nodemailer. Works with Gmail App Passwords, Resend SMTP, Postmark, Mailgun, SES SMTP, Mailpit, or any standard SMTP server.

```ts
import { createSmtpFromEnv, smtpEmailAdapter } from '@rvcms/email-smtp';

// Auto-configured from SMTP_* env vars (returns null if SMTP_HOST is unset)
const email = createSmtpFromEnv(process.env) ?? consoleEmailAdapter();

// Or configure explicitly:
const explicit = smtpEmailAdapter({
  host: 'smtp.example.com',
  port: 587,
  secure: false, // auto-true when port === 465
  auth: { user: 'apikey', pass: 'secret' },
  defaultFrom: 'rvcms <noreply@example.com>',
});
```

Environment variables read by `createSmtpFromEnv()`:

- `SMTP_HOST` (required to activate SMTP)
- `SMTP_PORT` (default `587`)
- `SMTP_SECURE` (`true` / `false`; defaults to `port === 465`)
- `SMTP_USER` & `SMTP_PASS` (optional auth)
- `SMTP_FROM` (default sender address)

Admins can verify SMTP connectivity and send test messages directly from `/admin/email`.
