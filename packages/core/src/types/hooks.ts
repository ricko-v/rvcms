import type { RequestContext } from './access.js';

export type CollectionHookOperation = 'create' | 'update' | 'delete' | 'read';

export interface CollectionHookArgs<T = Record<string, unknown>> {
  data: T;
  originalDoc?: Record<string, unknown>;
  id?: string;
  operation: CollectionHookOperation;
  req: RequestContext;
  collection: string;
}

export type CollectionHookFn<T = Record<string, unknown>, R = T | void> = (
  args: CollectionHookArgs<T>,
) => R | Promise<R>;

export interface CollectionHooks {
  beforeValidate?: Array<CollectionHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  beforeChange?: Array<CollectionHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  afterChange?: Array<CollectionHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  beforeDelete?: Array<CollectionHookFn<Record<string, unknown>, void>>;
  afterDelete?: Array<CollectionHookFn<Record<string, unknown>, void>>;
  afterRead?: Array<CollectionHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
}

export type GlobalHookOperation = 'read' | 'update';

export interface GlobalHookArgs<T = Record<string, unknown>> {
  data: T;
  originalDoc?: Record<string, unknown>;
  operation: GlobalHookOperation;
  req: RequestContext;
  global: string;
}

export type GlobalHookFn<T = Record<string, unknown>, R = T | void> = (
  args: GlobalHookArgs<T>,
) => R | Promise<R>;

export interface GlobalHooks {
  beforeValidate?: Array<GlobalHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  beforeChange?: Array<GlobalHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  afterChange?: Array<GlobalHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
  afterRead?: Array<GlobalHookFn<Record<string, unknown>, Record<string, unknown> | void>>;
}
