# @rvcms/storage-local

Local filesystem media storage adapter for **rvcms** with path-traversal protection.

## Installation

```bash
pnpm add @rvcms/storage-local @rvcms/core
```

## Quick Start

```ts
import { localStorageAdapter } from '@rvcms/storage-local';

const storage = localStorageAdapter({
  directory: './uploads',
  publicUrlBase: '/api/cms/media/file',
});
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
