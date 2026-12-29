import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MemoryDatabaseAdapter, createRVCMS } from '@rvcms/core';
import { runStorageAdapterContractTests } from '@rvcms/core/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  minioStorageAdapter,
  r2StorageAdapter,
  s3StorageAdapter,
} from '../src/index.js';

interface StoredObject {
  body: Buffer;
  contentType: string;
  etag: string;
}

function createMockS3Server() {
  const objects = new Map<string, StoredObject>();

  const server: Server = createServer((req, res) => {
    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const key = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''));

    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const etag = createHash('md5').update(body).digest('hex');
        objects.set(key, {
          body,
          contentType:
            (req.headers['content-type'] as string | undefined) ??
            'application/octet-stream',
          etag,
        });
        res.writeHead(200, { ETag: `"${etag}"` });
        res.end();
      });
      return;
    }

    if (req.method === 'HEAD') {
      const obj = objects.get(key);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': obj.contentType,
        'Content-Length': String(obj.body.byteLength),
        ETag: `"${obj.etag}"`,
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      const obj = objects.get(key);
      if (!obj) {
        res.writeHead(404, { 'Content-Type': 'application/xml' });
        res.end(
          '<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>',
        );
        return;
      }
      res.writeHead(200, {
        'Content-Type': obj.contentType,
        'Content-Length': String(obj.body.byteLength),
        ETag: `"${obj.etag}"`,
      });
      res.end(obj.body);
      return;
    }

    if (req.method === 'DELETE') {
      objects.delete(key);
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(405);
    res.end();
  });

  return {
    objects,
    start: () =>
      new Promise<string>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address() as AddressInfo;
          resolve(`http://127.0.0.1:${addr.port}`);
        });
      }),
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

const mockS3 = createMockS3Server();
let endpoint = '';

beforeAll(async () => {
  endpoint = await mockS3.start();
});

afterAll(async () => {
  await mockS3.stop();
});

beforeEach(() => {
  mockS3.objects.clear();
});

runStorageAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'S3StorageAdapter (AWS SDK v3)',
  async () => {
    const adapter = s3StorageAdapter({
      bucket: 'test-bucket',
      region: 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: 'test-access-key',
        secretAccessKey: 'test-secret-key',
      },
    });
    return {
      adapter,
      cleanup: async () => {
        adapter.destroy();
      },
    };
  },
);

describe('S3StorageAdapter specific behavior', () => {
  it('completes real SigV4 presigned PUT upload and presigned GET fetch', async () => {
    const adapter = s3StorageAdapter({
      bucket: 'rvcms-media',
      region: 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret',
      },
    });

    try {
      const cms = createRVCMS({
        db: new MemoryDatabaseAdapter(),
        storage: adapter,
      });
      await cms.init();

      const editorReq = {
        user: { id: 'u1', email: 'editor@rvcms.dev', role: 'editor' },
      };

      const presigned = await cms.media.requestPresignedUpload(
        {
          filename: 'direct-upload.txt',
          contentType: 'text/plain',
          size: 18,
          expiresIn: 120,
        },
        { req: editorReq },
      );

      expect(presigned.method).toBe('PUT');
      expect(presigned.uploadUrl).toContain('X-Amz-Signature=');
      expect(presigned.uploadUrl).toContain('X-Amz-Expires=120');

      // Real HTTP PUT using the presigned URL
      const putRes = await fetch(presigned.uploadUrl, {
        method: presigned.method,
        headers: presigned.headers,
        body: 'hello-from-browser',
      });
      expect(putRes.ok).toBe(true);

      const mediaDoc = await cms.media.confirmPresignedUpload(
        {
          key: presigned.key,
          filename: 'direct-upload.txt',
          contentType: 'text/plain',
          size: 18,
        },
        { req: editorReq },
      );

      const signedGetUrl = await cms.media.getMediaUrl(
        mediaDoc.id,
        { signed: true, expiresIn: 120 },
        { req: editorReq },
      );
      expect(signedGetUrl).toContain('X-Amz-Signature=');

      const getRes = await fetch(signedGetUrl);
      expect(getRes.ok).toBe(true);
      expect(await getRes.text()).toBe('hello-from-browser');
    } finally {
      adapter.destroy();
    }
  });

  it('applies keyPrefix and publicUrlBase cleanly', async () => {
    const adapter = s3StorageAdapter({
      bucket: 'my-bucket',
      region: 'us-east-1',
      endpoint,
      keyPrefix: '/cms/assets/',
      publicUrlBase: 'https://cdn.rvcms.dev/',
      credentials: { accessKeyId: 'k', secretAccessKey: 's' },
    });

    try {
      const res = await adapter.upload({
        key: 'posts/cover.png',
        body: Buffer.from('img'),
        contentType: 'image/png',
      });
      expect(res.url).toBe('https://cdn.rvcms.dev/cms/assets/posts/cover.png');
      expect(mockS3.objects.has('my-bucket/cms/assets/posts/cover.png')).toBe(
        true,
      );
    } finally {
      adapter.destroy();
    }
  });

  it('configures Cloudflare R2 and MinIO presets properly', async () => {
    const r2 = r2StorageAdapter({
      accountId: 'abc123',
      bucket: 'r2-bucket',
      credentials: { accessKeyId: 'k', secretAccessKey: 's' },
      publicUrlBase: 'https://pub.example.com',
    });
    expect(r2.region).toBe('auto');
    expect(r2.endpoint).toBe('https://abc123.r2.cloudflarestorage.com');
    expect(r2.forcePathStyle).toBe(true);
    expect(await r2.getUrl('a/b.png')).toBe('https://pub.example.com/a/b.png');
    r2.destroy();

    const minio = minioStorageAdapter({
      endpoint: 'http://localhost:9000/',
      bucket: 'local-bucket',
      credentials: { accessKeyId: 'minioadmin', secretAccessKey: 'minioadmin' },
    });
    expect(minio.region).toBe('us-east-1');
    expect(minio.endpoint).toBe('http://localhost:9000');
    expect(minio.forcePathStyle).toBe(true);
    expect(await minio.getUrl('a/b.png')).toBe(
      'http://localhost:9000/local-bucket/a/b.png',
    );
    minio.destroy();
  });
});
