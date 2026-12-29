import type { CollectionHooks, GlobalHooks } from '@rvcms/core';

export type RevalidateTarget =
  | string
  | string[]
  | ((doc: Record<string, unknown>, operation: string) => string | string[]);

export interface RevalidateHooksOptions {
  paths?: RevalidateTarget;
  tags?: RevalidateTarget;
  /**
   * When true, skips revalidation on draft-only saves for collections.
   */
  onlyPublished?: boolean;
  revalidatePathImpl?: (path: string) => void;
  revalidateTagImpl?: (tag: string, profile?: string) => void;
}

function resolveTargets(
  target: RevalidateTarget | undefined,
  doc: Record<string, unknown>,
  operation: string,
): string[] {
  if (!target) return [];
  const raw =
    typeof target === 'function' ? target(doc, operation) : target;
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

async function callNextRevalidate(
  paths: string[],
  tags: string[],
  options: RevalidateHooksOptions,
): Promise<void> {
  if (paths.length === 0 && tags.length === 0) return;

  let pathFn = options.revalidatePathImpl;
  let tagFn = options.revalidateTagImpl;

  if ((!pathFn && paths.length > 0) || (!tagFn && tags.length > 0)) {
    try {
      const nextCache = await import('next/cache');
      if (!pathFn && typeof nextCache.revalidatePath === 'function') {
        pathFn = (p: string) => nextCache.revalidatePath(p);
      }
      if (!tagFn && typeof nextCache.revalidateTag === 'function') {
        tagFn = (t: string, profile?: string) => {
          (
            nextCache.revalidateTag as (
              tag: string,
              profile?: string | { expire?: number },
            ) => void
          )(t, profile ?? 'max');
        };
      }
    } catch {
      // Safe no-op outside Next.js server request context (e.g. CLI scripts)
      return;
    }
  }

  for (const path of paths) {
    try {
      pathFn?.(path);
    } catch {
      // Ignore outside active Next.js incremental cache context
    }
  }
  for (const tag of tags) {
    try {
      tagFn?.(tag, 'max');
    } catch {
      // Ignore outside active Next.js incremental cache context
    }
  }
}

export function createRevalidateHooks(
  options: RevalidateHooksOptions,
): CollectionHooks {
  const trigger = async (
    doc: Record<string, unknown>,
    operation: string,
    originalDoc?: Record<string, unknown>,
  ) => {
    if (options.onlyPublished && operation !== 'delete') {
      const isNowPublished = doc.status === 'published';
      const wasPublished = originalDoc?.status === 'published';
      if (!isNowPublished && !wasPublished) {
        return;
      }
    }

    const paths = resolveTargets(options.paths, doc, operation);
    const tags = resolveTargets(options.tags, doc, operation);
    await callNextRevalidate(paths, tags, options);
  };

  return {
    afterChange: [
      async ({ data, originalDoc, operation }) => {
        await trigger(data, operation, originalDoc);
        return data;
      },
    ],
    afterDelete: [
      async ({ data, originalDoc }) => {
        await trigger(data, 'delete', originalDoc);
      },
    ],
  };
}

export function createGlobalRevalidateHooks(
  options: Omit<RevalidateHooksOptions, 'onlyPublished'>,
): GlobalHooks {
  return {
    afterChange: [
      async ({ data, operation }) => {
        const paths = resolveTargets(options.paths, data, operation);
        const tags = resolveTargets(options.tags, data, operation);
        await callNextRevalidate(paths, tags, options);
        return data;
      },
    ],
  };
}
