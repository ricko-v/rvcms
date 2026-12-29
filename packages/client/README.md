# @rvcms/client

Zero-dependency typed fetch SDK for consuming **rvcms** REST APIs from browsers, Node.js, and edge runtimes.

## Installation

```bash
pnpm add @rvcms/client
```

## Quick Start

```ts
import { createRVCMSClient } from '@rvcms/client';

const client = createRVCMSClient({
  baseUrl: 'https://your-site.example.com/api/cms',
  apiKey: process.env.RVCMS_API_KEY,
});

const posts = await client.collection('posts').find({
  status: 'published',
  limit: 10,
});
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
