import type { WhereClause } from './query.js';

export type UserRole = 'admin' | 'editor' | 'viewer' | (string & {});

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
  [key: string]: unknown;
}

export interface RequestContext {
  user: AuthUser | null;
  apiKeyId?: string;
  overrideAccess?: boolean;
  locale?: string;
  metadata?: Record<string, unknown>;
}

export type AccessResult = boolean | WhereClause;

export type AccessFn = (args: {
  req: RequestContext;
  id?: string;
  data?: Record<string, unknown>;
}) => AccessResult | Promise<AccessResult>;

export interface AccessControlConfig {
  read?: AccessFn;
  create?: AccessFn;
  update?: AccessFn;
  delete?: AccessFn;
}

export interface GlobalAccessControlConfig {
  read?: AccessFn;
  update?: AccessFn;
}

export type SystemPermissionKey =
  | 'media'
  | 'users'
  | 'roles'
  | 'menus'
  | 'activity'
  | 'api_keys'
  | 'webhooks'
  | 'email'
  | 'theme'
  | 'forms'
  | 'redirects'
  | 'content_types'
  | 'system';

export const SYSTEM_PERMISSION_KEYS: readonly SystemPermissionKey[] = [
  'media',
  'users',
  'roles',
  'menus',
  'activity',
  'api_keys',
  'webhooks',
  'email',
  'theme',
  'forms',
  'redirects',
  'content_types',
  'system',
];

export interface RoleCollectionPermission {
  read?: boolean;
  create?: boolean;
  update?: boolean;
  delete?: boolean;
}

export interface RoleGlobalPermission {
  read?: boolean;
  update?: boolean;
}

export interface RolePermissions {
  collections?: Record<string, RoleCollectionPermission>;
  globals?: Record<string, RoleGlobalPermission>;
  system?: Partial<Record<SystemPermissionKey, boolean>>;
}
