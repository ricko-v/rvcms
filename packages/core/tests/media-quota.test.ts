import { describe, expect, it } from 'vitest';
import {
  createRVCMS,
  defineConfig,
  MemoryDatabaseAdapter,
  type StorageAdapter,
} from '../src/index.js';

function createMockStorage(): StorageAdapter {
  const store = new Map<string, Uint8Array>();
  return {
    name: 'mock',
    provider: 'local',
    supportsPresignedUpload: false,
    async upload(input) {
      const bytes =
        input.body instanceof Uint8Array
          ? input.body
          : input.body instanceof ArrayBuffer
            ? new Uint8Array(input.body)
            : new Uint8Array(0);
      store.set(input.key, bytes);
      return {
        key: input.key,
        url: `/files/${input.key}`,
        size: bytes.byteLength,
        contentType: input.contentType,
      };
    },
    async delete(key) {
      store.delete(key);
    },
    async exists(key) {
      return store.has(key);
    },
    async getUrl(key) {
      return `/files/${key}`;
    },
  };
}

const adminReq = {
  user: {
    id: 'admin-1',
    email: 'admin@rvcms.dev',
    name: 'Admin',
    role: 'admin' as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
};

describe('media storage quotas (Tahap 4)', () => {
  it('enforces media.maxTotalBytes with HTTP 413 and tracks getStorageUsage()', async () => {
    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        storage: createMockStorage(),
        media: { maxTotalBytes: 20 },
      }),
    );
    await cms.init();

    await cms.media.upload(
      {
        filename: 'a.txt',
        contentType: 'text/plain',
        body: new Uint8Array(12),
      },
      { req: adminReq },
    );

    const usage = await cms.media.getStorageUsage();
    expect(usage).toEqual({ totalBytes: 12, assetCount: 1 });

    await expect(
      cms.media.upload(
        {
          filename: 'b.txt',
          contentType: 'text/plain',
          body: new Uint8Array(10),
        },
        { req: adminReq },
      ),
    ).rejects.toMatchObject({
      code: 'STORAGE_QUOTA_EXCEEDED',
      statusCode: 413,
    });

    await cms.close();
  });

  it('supports custom async media.checkQuota callback', async () => {
    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        storage: createMockStorage(),
        media: {
          checkQuota: ({ currentAssetCount }) =>
            currentAssetCount >= 1
              ? { allowed: false, reason: 'Free plan allows 1 file only.' }
              : { allowed: true },
        },
      }),
    );
    await cms.init();

    await cms.media.upload(
      {
        filename: 'first.txt',
        contentType: 'text/plain',
        body: new Uint8Array(4),
      },
      { req: adminReq },
    );

    await expect(
      cms.media.upload(
        {
          filename: 'second.txt',
          contentType: 'text/plain',
          body: new Uint8Array(4),
        },
        { req: adminReq },
      ),
    ).rejects.toMatchObject({
      code: 'STORAGE_QUOTA_EXCEEDED',
      statusCode: 413,
      message: 'Free plan allows 1 file only.',
    });

    await cms.close();
  });
});
