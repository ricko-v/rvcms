import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CollectionHooks, GlobalHooks } from '../types/hooks.js';

export type WebhookEventType = 'create' | 'update' | 'delete';

export interface WebhookEventPayload {
  event: WebhookEventType;
  target: 'collection' | 'global';
  slug: string;
  id?: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export interface WebhookHooksOptions {
  url: string;
  secret?: string;
  events?: WebhookEventType[];
  headers?: Record<string, string>;
  timeoutMs?: number;
  throwOnError?: boolean;
  onError?: (error: unknown, event: WebhookEventPayload) => void;
  fetchImpl?: typeof fetch;
}

export function signWebhookPayload(payload: string, secret: string): string {
  const digest = createHmac('sha256', secret).update(payload).digest('hex');
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = signWebhookPayload(payload, secret);
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function deliverWebhook(
  options: WebhookHooksOptions,
  payload: WebhookEventPayload,
): Promise<void> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-RVCMS-Event': `${payload.target}.${payload.event}`,
    ...(options.headers ?? {}),
  };

  if (options.secret) {
    headers['X-RVCMS-Signature'] = signWebhookPayload(body, options.secret);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 5000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(options.url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Webhook delivery failed with HTTP ${res.status}`);
    }
  } catch (error) {
    options.onError?.(error, payload);
    if (options.throwOnError) {
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
}

export function createWebhookHooks(
  options: WebhookHooksOptions,
): CollectionHooks {
  const enabledEvents = new Set<WebhookEventType>(
    options.events ?? ['create', 'update', 'delete'],
  );

  return {
    afterChange: [
      async ({ collection, data, id, operation }) => {
        if (
          (operation === 'create' || operation === 'update') &&
          enabledEvents.has(operation)
        ) {
          await deliverWebhook(options, {
            event: operation,
            target: 'collection',
            slug: collection,
            id,
            timestamp: new Date().toISOString(),
            data,
          });
        }
        return data;
      },
    ],
    afterDelete: [
      async ({ collection, data, id }) => {
        if (enabledEvents.has('delete')) {
          await deliverWebhook(options, {
            event: 'delete',
            target: 'collection',
            slug: collection,
            id,
            timestamp: new Date().toISOString(),
            data,
          });
        }
      },
    ],
  };
}

export function createGlobalWebhookHooks(
  options: Omit<WebhookHooksOptions, 'events'>,
): GlobalHooks {
  return {
    afterChange: [
      async ({ global, data }) => {
        await deliverWebhook(options, {
          event: 'update',
          target: 'global',
          slug: global,
          timestamp: new Date().toISOString(),
          data,
        });
        return data;
      },
    ],
  };
}
