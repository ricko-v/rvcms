# @rvcms/core

Database-agnostic universal headless CMS core engine, schema builder, auth/RBAC/2FA, localization, webhooks, analytics, and media service.

## Installation

```bash
pnpm add @rvcms/core
```

## Quick Start

```ts
import { createRVCMS, defineConfig, field } from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';

export const config = defineConfig({
  db: sqliteAdapter({ url: 'file:./rvcms.db' }),
  collections: [
    {
      slug: 'posts',
      drafts: true,
      fields: [
        field.text('title', { required: true }),
        field.slug('slug', { from: 'title', required: true, unique: true }),
        field.richtext('content'),
      ],
    },
  ],
});

const cms = createRVCMS(config);
await cms.init();
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
