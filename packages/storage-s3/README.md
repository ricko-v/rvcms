# @rvcms/storage-s3

S3-compatible object storage adapter for **rvcms** (AWS S3, Cloudflare R2, MinIO, Backblaze B2) with presigned upload support.

## Installation

```bash
pnpm add @rvcms/storage-s3 @rvcms/core
```

## Quick Start

```ts
import { s3StorageAdapter, r2StorageAdapter, minioStorageAdapter } from '@rvcms/storage-s3';

const s3 = s3StorageAdapter({
  bucket: process.env.S3_BUCKET!,
  region: process.env.S3_REGION ?? 'us-east-1',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  },
});
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
