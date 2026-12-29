import { createRVCMS, RVCMS, type RVCMSConfig } from '@rvcms/core';

const DEFAULT_CACHE_KEY = '__rvcms_default__';

interface GlobalCache {
  __rvcmsInstances?: Map<string, Promise<RVCMS>>;
}

function getCache(): Map<string, Promise<RVCMS>> {
  const g = globalThis as unknown as GlobalCache;
  if (!g.__rvcmsInstances) {
    g.__rvcmsInstances = new Map();
  }
  return g.__rvcmsInstances;
}

export interface CreateLocalCMSOptions {
  cacheKey?: string;
}

/**
 * Creates an HMR-safe singleton accessor for RVCMS in Next.js Server Components,
 * Server Actions, and Route Handlers.
 */
export function createLocalCMS(
  configOrFactory: RVCMSConfig | (() => RVCMSConfig | Promise<RVCMSConfig>),
  options: CreateLocalCMSOptions = {},
): () => Promise<RVCMS> {
  const cacheKey = options.cacheKey ?? DEFAULT_CACHE_KEY;

  return async () => {
    const cache = getCache();
    let instancePromise = cache.get(cacheKey);
    if (instancePromise) {
      const existing: unknown = await instancePromise;
      if (existing instanceof RVCMS) {
        return existing;
      }
      // Stale cached instance from an older HMR/rebuild prototype — replace cleanly
      cache.delete(cacheKey);
      try {
        await (existing as { close?: () => Promise<void> } | null)?.close?.();
      } catch {
        // Ignore teardown errors on stale instances
      }
      instancePromise = undefined;
    }

    if (!instancePromise) {
      instancePromise = (async () => {
        const config =
          typeof configOrFactory === 'function'
            ? await configOrFactory()
            : configOrFactory;
        const cms = createRVCMS(config);
        await cms.init();
        return cms;
      })();
      cache.set(cacheKey, instancePromise);
      instancePromise.catch(() => {
        cache.delete(cacheKey);
      });
    }
    return instancePromise;
  };
}

export async function resetLocalCMS(
  cacheKey = DEFAULT_CACHE_KEY,
): Promise<void> {
  const cache = getCache();
  const existing = cache.get(cacheKey);
  cache.delete(cacheKey);
  if (existing) {
    try {
      const cms = await existing;
      await cms.close();
    } catch {
      // Ignore errors while tearing down failed instances
    }
  }
}
