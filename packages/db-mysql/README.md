# @rvcms/db-mysql

MySQL 8+ and MariaDB database adapter for **rvcms** powered by Drizzle ORM and `mysql2`.

## Installation

```bash
pnpm add @rvcms/db-mysql @rvcms/core
```

## Quick Start

```ts
import { mysqlAdapter } from '@rvcms/db-mysql';

const db = mysqlAdapter({
  uri: process.env.DATABASE_URL!,
});
```

You can also pass `connectionString` (alias for `uri`), an existing `mysql2/promise` `pool`, or a custom Drizzle `drizzle` instance.

## Testing Against Live MySQL

```bash
MYSQL_TEST_URL=mysql://root:root@localhost:3306/rvcms_test pnpm --filter @rvcms/db-mysql test
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
