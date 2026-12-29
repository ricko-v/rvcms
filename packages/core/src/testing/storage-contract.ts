import { MemoryDatabaseAdapter } from '../adapters/memory-db.js';
import { createRVCMS } from '../engine/rvcms.js';
import { ValidationError } from '../errors.js';
import type { StorageAdapter } from '../types/adapters.js';
import type { ContractTestApi } from './adapter-contract.js';

export interface ContractStorageHandle {
  adapter: StorageAdapter;
  cleanup?: () => Promise<void>;
}

async function readStreamToBuffer(
  stream: ReadableStream<Uint8Array>,
): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export function runStorageAdapterContractTests(
  api: ContractTestApi,
  suiteName: string,
  factory: () => Promise<ContractStorageHandle>,
): void {
  const { describe, it, beforeEach, afterEach, expect } = api;

  describe(`StorageAdapter Contract: ${suiteName}`, () => {
    let handle: ContractStorageHandle;
    let adapter: StorageAdapter;

    beforeEach(async () => {
      handle = await factory();
      adapter = handle.adapter;
    });

    afterEach(async () => {
      if (handle.cleanup) {
        await handle.cleanup();
      }
    });

    it('uploads Buffer, Uint8Array, and ReadableStream bodies and returns metadata', async () => {
      const bufRes = await adapter.upload({
        key: 'tests/buffer.txt',
        body: Buffer.from('hello-buffer'),
        contentType: 'text/plain',
        metadata: { source: 'contract' },
      });
      expect(bufRes.key).toBe('tests/buffer.txt');
      expect(bufRes.url).toBeTruthy();
      expect(bufRes.size).toBe(12);

      const uint8 = new TextEncoder().encode('hello-uint8');
      const u8Res = await adapter.upload({
        key: 'tests/uint8.txt',
        body: uint8,
        contentType: 'text/plain',
      });
      expect(u8Res.key).toBe('tests/uint8.txt');
      expect(u8Res.size).toBe(uint8.byteLength);

      const streamBody = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('hello-'));
          controller.enqueue(new TextEncoder().encode('stream'));
          controller.close();
        },
      });
      const streamRes = await adapter.upload({
        key: 'tests/stream.txt',
        body: streamBody,
        contentType: 'text/plain',
      });
      expect(streamRes.key).toBe('tests/stream.txt');
      expect(streamRes.size).toBe(12);
    });

    it('reports exists accurately before and after upload/delete', async () => {
      expect(await adapter.exists('tests/missing.txt')).toBe(false);

      await adapter.upload({
        key: 'tests/present.txt',
        body: Buffer.from('data'),
        contentType: 'text/plain',
      });
      expect(await adapter.exists('tests/present.txt')).toBe(true);

      await adapter.delete('tests/present.txt');
      expect(await adapter.exists('tests/present.txt')).toBe(false);

      // Deleting a missing key should be idempotent
      await adapter.delete('tests/present.txt');
    });

    it('reads back exact bytes via getStream when supported', async () => {
      const payload = Buffer.from('exact-binary-\x00\x01\x02-payload');
      await adapter.upload({
        key: 'tests/binary.bin',
        body: payload,
        contentType: 'application/octet-stream',
      });

      if (adapter.getStream) {
        const stream = await adapter.getStream('tests/binary.bin');
        const readBack = await readStreamToBuffer(stream);
        expect(readBack.equals(payload)).toBe(true);
      }
    });

    it('returns a valid URL via getUrl', async () => {
      await adapter.upload({
        key: 'images/my photo.png',
        body: Buffer.from('png'),
        contentType: 'image/png',
      });
      const url = await adapter.getUrl('images/my photo.png');
      expect(typeof url).toBe('string');
      expect(url.length).toBeGreaterThan(0);
    });

    it('rejects unsafe keys with ValidationError', async () => {
      for (const badKey of ['../escape.txt', '/absolute.txt', 'a\0b.txt']) {
        let threw = false;
        try {
          await adapter.upload({
            key: badKey,
            body: Buffer.from('nope'),
            contentType: 'text/plain',
          });
        } catch (err) {
          threw = err instanceof ValidationError;
        }
        expect(threw).toBe(true);
      }
    });

    it('integrates end-to-end with RVCMS MediaService', async () => {
      const cms = createRVCMS({
        db: new MemoryDatabaseAdapter(),
        storage: adapter,
      });
      await cms.init();

      const editorReq = {
        user: { id: 'u1', email: 'editor@rvcms.dev', role: 'editor' },
      };

      const mediaDoc = await cms.media.upload(
        {
          filename: 'contract-image.txt',
          body: Buffer.from('cms-media-content'),
          contentType: 'text/plain',
          alt: 'Contract test',
        },
        { req: editorReq },
      );

      expect(mediaDoc.id).toBeTruthy();
      expect(await adapter.exists(String(mediaDoc.key))).toBe(true);

      const deleted = await cms.media.deleteMedia(mediaDoc.id, {
        req: editorReq,
      });
      expect(deleted).toBe(true);
      expect(await adapter.exists(String(mediaDoc.key))).toBe(false);
    });
  });
}
