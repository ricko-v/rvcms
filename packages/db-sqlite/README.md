# @rvcms/db-sqlite

SQLite and LibSQL/Turso database adapter for **rvcms** powered by Drizzle ORM.

## Installation

```bash
pnpm add @rvcms/db-sqlite @rvcms/core
```

## Quick Start

```ts
import { sqliteAdapter } from '@rvcms/db-sqlite';

// Local file
const db = sqliteAdapter({ url: 'file:./rvcms.db' });

// Or Turso / LibSQL remote database
const remoteDb = sqliteAdapter({
  url: process.env.TURSO_DATABASE_URL!,
  authToken: process.env.TURSO_AUTH_TOKEN,
});
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
