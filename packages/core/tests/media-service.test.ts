import { describe, expect, it } from 'vitest';
import {
  ForbiddenError,
  MemoryDatabaseAdapter,
  NotFoundError,
  RVCMSError,
  ValidationError,
  createRVCMS,
  type RequestContext,
  type StorageAdapter,
} from '../src/index.js';

function createMockStorage(supportsPresign = true): {
  adapter: StorageAdapter;
  objects: Map<string, { body: Buffer; contentType: string }>;
} {
  const objects = new Map<string, { body: Buffer; contentType: string }>();

  const adapter: StorageAdapter = {
    name: 'mock-s3',
    provider: 's3',
    supportsPresignedUpload: supportsPresign,
    async upload(input) {
      const buf =
        input.body instanceof Uint8Array
          ? Buffer.from(input.body)
          : input.body instanceof ArrayBuffer
            ? Buffer.from(new Uint8Array(input.body))
            : Buffer.alloc(0);
      objects.set(input.key, { body: buf, contentType: input.contentType });
      return {
        key: input.key,
        url: `https://cdn.example.com/${input.key}`,
        size: buf.byteLength,
      };
    },
    async delete(key) {
      objects.delete(key);
    },
    async exists(key) {
      return objects.has(key);
    },
    async getUrl(key, options) {
      const base = `https://cdn.example.com/${key}`;
      return options?.signed ? `${base}?sig=mock` : base;
    },
    ...(supportsPresign
      ? {
          async getPresignedUploadUrl(input) {
            return {
              key: input.key,
              uploadUrl: `https://s3.example.com/upload/${input.key}?presigned=1`,
              publicUrl: `https://cdn.example.com/${input.key}`,
              method: 'PUT' as const,
              headers: { 'Content-Type': input.contentType },
              expiresAt: new Date(Date.now() + 600_000).toISOString(),
            };
          },
        }
      : {}),
    async getStream(key) {
      const obj = objects.get(key);
      if (!obj) throw new Error('Not found');
      return new ReadableStream({
        start(controller) {
          controller.enqueue(obj.body);
          controller.close();
        },
      });
    },
  };

  return { adapter, objects };
}

const editorReq: RequestContext = {
  user: { id: 'u1', email: 'editor@rvcms.dev', role: 'editor' },
};

const viewerReq: RequestContext = {
  user: { id: 'u2', email: 'viewer@rvcms.dev', role: 'viewer' },
};

describe('MediaService', () => {
  it('uploads, retrieves URL, and deletes media keeping storage in sync', async () => {
    const mock = createMockStorage();
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: mock.adapter,
    });
    await cms.init();

    const doc = await cms.media.upload(
      {
        filename: 'Hero Banner!.PNG',
        body: Buffer.from('fake-png-bytes'),
        contentType: 'image/png',
        alt: 'Hero',
        folder: 'Blog Images',
      },
      { req: editorReq },
    );

    expect(String(doc.key)).toMatch(/^blog-images\/\d{4}\/\d{2}\/.+-hero-banner\.png$/);
    expect(doc.storageProvider).toBe('s3');
    expect(doc.size).toBe(14);
    expect(mock.objects.has(String(doc.key))).toBe(true);

    const signedUrl = await cms.media.getMediaUrl(
      doc.id,
      { signed: true },
      { req: viewerReq },
    );
    expect(signedUrl).toContain('?sig=mock');

    expect(await cms.media.deleteMedia(doc.id, { req: editorReq })).toBe(true);
    expect(mock.objects.has(String(doc.key))).toBe(false);
    expect(await cms.findById('media', doc.id, { req: viewerReq })).toBeNull();
  });

  it('enforces MIME types, max file size, and RBAC', async () => {
    const mock = createMockStorage();
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: mock.adapter,
    });
    await cms.init();

    await expect(
      cms.media.upload(
        {
          filename: 'nope.png',
          body: Buffer.from('123'),
          contentType: 'image/png',
        },
        { req: viewerReq },
      ),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      cms.media.upload(
        {
          filename: 'script.sh',
          body: Buffer.from('echo hi'),
          contentType: 'text/x-shellscript',
          allowedMimeTypes: ['image/*'],
        },
        { req: editorReq },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      cms.media.upload(
        {
          filename: 'big.png',
          body: Buffer.from('0123456789'),
          contentType: 'image/png',
          maxFileSize: 5,
        },
        { req: editorReq },
      ),
    ).rejects.toThrow(ValidationError);
  });

  it('supports presigned upload request & confirm flow', async () => {
    const mock = createMockStorage(true);
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: mock.adapter,
    });
    await cms.init();

    const presigned = await cms.media.requestPresignedUpload(
      {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
        size: 1200,
      },
      { req: editorReq },
    );
    expect(presigned.method).toBe('PUT');
    expect(presigned.uploadUrl).toContain('presigned=1');

    // Before object is actually uploaded to S3, confirm throws NotFoundError
    await expect(
      cms.media.confirmPresignedUpload(
        {
          key: presigned.key,
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
          size: 1200,
        },
        { req: editorReq },
      ),
    ).rejects.toThrow(NotFoundError);

    // Simulate browser PUT directly to S3
    mock.objects.set(presigned.key, {
      body: Buffer.from('jpeg-data'),
      contentType: 'image/jpeg',
    });

    const mediaDoc = await cms.media.confirmPresignedUpload(
      {
        key: presigned.key,
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
        size: 9,
        alt: 'Uploaded directly',
      },
      { req: editorReq },
    );
    expect(mediaDoc.key).toBe(presigned.key);
    expect(mediaDoc.alt).toBe('Uploaded directly');
  });

  it('rejects presign when storage adapter does not support it', async () => {
    const mock = createMockStorage(false);
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: mock.adapter,
    });
    await cms.init();

    await expect(
      cms.media.requestPresignedUpload(
        {
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
        },
        { req: editorReq },
      ),
    ).rejects.toThrow(RVCMSError);
  });

  it('finds media usages across collections and globals', async () => {
    const mock = createMockStorage(false);
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      storage: mock.adapter,
      collections: [
        {
          slug: 'posts',
          label: 'Post',
          fields: [
            { name: 'title', type: 'text', required: true },
            { name: 'cover', type: 'media' },
            { name: 'notes', type: 'text' },
          ],
          access: {
            read: () => true,
            create: () => true,
            update: () => true,
            delete: () => true,
          },
        },
      ],
      globals: [
        {
          slug: 'site_settings',
          label: 'Site Settings',
          fields: [{ name: 'logo', type: 'media' }],
          access: { read: () => true, update: () => true },
        },
      ],
    });
    await cms.init();

    const uploaded = await cms.media.upload(
      {
        filename: 'brand.png',
        body: Buffer.from('png-data'),
        contentType: 'image/png',
      },
      { req: editorReq },
    );

    expect(
      await cms.findMediaUsages(uploaded.id, { req: editorReq }),
    ).toEqual([]);

    const post1 = await cms.create(
      'posts',
      { title: 'Cover Post', cover: uploaded.id },
      { req: editorReq },
    );
    const post2 = await cms.create(
      'posts',
      { title: 'URL Post', notes: `inline ${String(uploaded.url)}` },
      { req: editorReq },
    );
    await cms.updateGlobal(
      'site_settings',
      { logo: uploaded.id },
      { req: editorReq },
    );

    const usages = await cms.findMediaUsages(uploaded.id, { req: editorReq });
    expect(usages).toHaveLength(3);
    expect(usages).toEqual(
      expect.arrayContaining([
        { kind: 'collection', slug: 'posts', id: post1.id, title: 'Cover Post' },
        { kind: 'collection', slug: 'posts', id: post2.id, title: 'URL Post' },
        { kind: 'global', slug: 'site_settings', title: 'Site Settings' },
      ]),
    );
  });
});
