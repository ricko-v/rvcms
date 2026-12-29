import type {
  AccessControlConfig,
  GlobalAccessControlConfig,
} from './access.js';
import type { FieldDefinition } from './fields.js';
import type { CollectionHooks, GlobalHooks } from './hooks.js';
import type { DocumentStatus, SortSpec } from './query.js';

export interface BaseDocument {
  id: string;
  status?: DocumentStatus;
  scheduledPublishAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

export interface CollectionAdminConfig {
  listColumns?: string[];
  defaultSort?: SortSpec;
  useAsTitle?: string;
  previewPath?: string;
  icon?: string;
  group?: string;
  hidden?: boolean;
}

export interface CollectionVersionsConfig {
  maxPerDoc?: number;
}

export interface CollectionConfig {
  slug: string;
  label?: string;
  pluralLabel?: string;
  description?: string;
  fields: FieldDefinition[];
  /**
   * Whether the collection supports draft/published status.
   * Defaults to true.
   */
  drafts?: boolean;
  /**
   * Whether createdAt and updatedAt timestamps are automatically managed.
   * Defaults to true.
   */
  timestamps?: boolean;
  /**
   * Whether delete operations soft-delete documents by setting deletedAt (Trash).
   * Defaults to false.
   */
  softDelete?: boolean;
  /**
   * Whether document snapshots are stored automatically on create, update, publish, and restore.
   * Pass `true` (default max 25 per doc) or `{ maxPerDoc }`. Defaults to false.
   */
  versions?: boolean | CollectionVersionsConfig;
  /**
   * Internal flag indicating a built-in system collection.
   */
  system?: boolean;
  access?: AccessControlConfig;
  hooks?: CollectionHooks;
  admin?: CollectionAdminConfig;
}

export interface GlobalAdminConfig {
  icon?: string;
  group?: string;
  hidden?: boolean;
}

export interface GlobalConfig {
  slug: string;
  label?: string;
  description?: string;
  fields: FieldDefinition[];
  access?: GlobalAccessControlConfig;
  hooks?: GlobalHooks;
  admin?: GlobalAdminConfig;
}
