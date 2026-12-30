import type { RVCMSPluginSummary } from './plugin.js';
import type { BaseDocument } from './schema.js';

export type FormFieldType =
  | 'text'
  | 'email'
  | 'textarea'
  | 'number'
  | 'select'
  | 'checkbox';

export interface FormFieldDefinition {
  id: string;
  name: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface PublicFormDefinition {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  fields: FormFieldDefinition[];
  submitLabel: string;
  successMessage: string;
  honeypotField?: string | null;
}

export type FormSubmissionStatus = 'unread' | 'read' | 'archived';

export interface FormSubmitResult {
  ok: true;
  id: string | null;
  message: string;
  spamFiltered?: boolean;
}

export type ResolvedRedirect =
  | {
      matched: true;
      id: string;
      fromPath: string;
      toUrl: string;
      statusCode: 301 | 302;
    }
  | { matched: false };

export interface SyncMenuResult {
  menu: BaseDocument;
  added: string[];
}

export interface GlobalSearchHit {
  kind: 'document' | 'media';
  collection: string;
  collectionLabel: string;
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  path: string;
}

export interface SystemDiagnosticsSummary {
  db: { name: string; dialect: string };
  storage: {
    name: string;
    provider: string;
    supportsPresignedUpload: boolean;
  } | null;
  email: {
    name: string;
    provider: string;
    configured: boolean;
    verified: boolean;
  } | null;
  localization: {
    defaultLocale: string;
    locales: Array<{ code: string; label: string }>;
    fallback: boolean;
  } | null;
  activeTheme: string;
  counts: {
    collections: Array<{
      slug: string;
      label: string;
      dynamic: boolean;
      count: number;
    }>;
    system: Record<string, number>;
  };
  totalMediaBytes: number;
  plugins: RVCMSPluginSummary[];
  nodeVersion: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface FullBackupSnapshot {
  version: '1.0';
  exportedAt: string;
  dbDialect: string;
  contentTypes: BaseDocument[];
  collections: Record<string, BaseDocument[]>;
  globals: Record<string, Record<string, unknown>>;
  roles: BaseDocument[];
  menus: BaseDocument[];
  forms: BaseDocument[];
  redirects: BaseDocument[];
}

export interface RestoreBackupResult {
  dryRun: boolean;
  contentTypesCreated: number;
  documentsCreated: number;
  documentsUpdated: number;
  globalsUpdated: number;
  rolesRestored: number;
  menusRestored: number;
  formsRestored: number;
  redirectsRestored: number;
  errors: string[];
}
