import type { RVCMS } from '../engine/rvcms.js';
import type { RequestContext } from './access.js';
import type { ResolvedConfig, RVCMSConfig } from './config.js';
import type { CollectionConfig } from './schema.js';

export type RVCMSPluginHttpMethod =
  | 'GET'
  | 'POST'
  | 'PATCH'
  | 'PUT'
  | 'DELETE'
  | '*';

export interface RVCMSPluginRouteContext {
  cms: RVCMS;
  req: RequestContext;
  request: Request;
  url: URL;
  method: string;
  params: Record<string, string>;
}

export interface RVCMSPluginRoute {
  method: RVCMSPluginHttpMethod;
  path: string;
  summary?: string;
  description?: string;
  requireAuth?: boolean;
  requireAdmin?: boolean;
  handler: (ctx: RVCMSPluginRouteContext) => Promise<Response> | Response;
}

export interface RVCMSPlugin {
  name: string;
  version?: string;
  description?: string;
  extendConfig?: (config: RVCMSConfig) => RVCMSConfig;
  /**
   * Optional hook invoked whenever a dynamic content type is registered from the database
   * (e.g. Schema Studio collections like `pages`), allowing plugins to augment dynamic
   * collections with fields and hooks too.
   */
  extendCollection?: (
    collection: CollectionConfig,
    config: ResolvedConfig,
  ) => CollectionConfig;
  routes?: RVCMSPluginRoute[];
  onInit?: (cms: RVCMS) => Promise<void> | void;
  onClose?: (cms: RVCMS) => Promise<void> | void;
}

export interface RVCMSPluginRouteSummary {
  method: RVCMSPluginHttpMethod;
  path: string;
  summary?: string;
  requireAuth?: boolean;
  requireAdmin?: boolean;
}

export interface RVCMSPluginSummary {
  name: string;
  version?: string;
  description?: string;
  routes: RVCMSPluginRouteSummary[];
}
