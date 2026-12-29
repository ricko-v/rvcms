# @rvcms/db-postgres

PostgreSQL database adapter for **rvcms** powered by Drizzle ORM and `node-postgres`.

## Installation

```bash
pnpm add @rvcms/db-postgres @rvcms/core
```

## Quick Start

```ts
import { postgresAdapter } from '@rvcms/db-postgres';

const db = postgresAdapter({
  connectionString: process.env.DATABASE_URL!,
});
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
