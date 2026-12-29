import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MemoryDatabaseAdapter,
  createGlobalWebhookHooks,
  createRVCMS,
  createWebhookHooks,
  field,
  verifyWebhookSignature,
} from '../src/index.js';

interface ReceivedWebhook {
  eventHeader: string;
  signatureHeader: string;
  customHeader?: string;
  rawBody: string;
}

const received: ReceivedWebhook[] = [];
let server: Server;
let baseUrl = '';
let nextStatus = 200;

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({
        eventHeader: String(req.headers['x-rvcms-event'] ?? ''),
        signatureHeader: String(req.headers['x-rvcms-signature'] ?? ''),
        customHeader: req.headers['x-custom'] as string | undefined,
        rawBody: Buffer.concat(chunks).toString('utf8'),
      });
      res.writeHead(nextStatus);
      res.end('ok');
    });
  });

  baseUrl = await new Promise<string>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  received.length = 0;
  nextStatus = 200;
});

describe('Webhook hooks', () => {
  it('delivers signed collection and global webhooks with HMAC-SHA256 verification', async () => {
    const secret = 'whsec_test_secret';
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          hooks: createWebhookHooks({
            url: `${baseUrl}/hook`,
            secret,
            headers: { 'X-Custom': 'yes' },
          }),
        },
      ],
      globals: [
        {
          slug: 'settings',
          fields: [field.text('name')],
          hooks: createGlobalWebhookHooks({
            url: `${baseUrl}/global-hook`,
            secret,
          }),
        },
      ],
    });

    await cms.init();
    const req = { user: null, overrideAccess: true };

    const post = await cms.create('posts', { title: 'Hello Webhook' }, { req });
    await cms.update('posts', post.id, { title: 'Updated Webhook' }, { req });
    await cms.delete('posts', post.id, { req });
    await cms.updateGlobal('settings', { name: 'RVCMS' }, { req });

    expect(received.map((r) => r.eventHeader)).toEqual([
      'collection.create',
      'collection.update',
      'collection.delete',
      'global.update',
    ]);

    for (const item of received) {
      expect(
        verifyWebhookSignature(item.rawBody, item.signatureHeader, secret),
      ).toBe(true);
      expect(
        verifyWebhookSignature(item.rawBody, item.signatureHeader, 'wrong'),
      ).toBe(false);
    }
    expect(received[0]?.customHeader).toBe('yes');
  });

  it('does not block saves when webhook fails and throwOnError is false', async () => {
    nextStatus = 500;
    const errors: unknown[] = [];

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          hooks: createWebhookHooks({
            url: `${baseUrl}/failing`,
            throwOnError: false,
            onError: (err) => errors.push(err),
          }),
        },
      ],
    });

    await cms.init();
    const post = await cms.create(
      'posts',
      { title: 'Saved Anyway' },
      { req: { user: null, overrideAccess: true } },
    );
    expect(post.title).toBe('Saved Anyway');
    expect(errors.length).toBe(1);
  });
});
