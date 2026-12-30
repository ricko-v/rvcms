import type {
  DatabaseAdapter,
  EmailAdapter,
  StorageAdapter,
} from './adapters.js';
import type { RVCMSPlugin } from './plugin.js';
import type { CollectionConfig, GlobalConfig } from './schema.js';

export type AdminThemeAlgorithm = 'light' | 'dark' | 'compact';

export interface AdminThemePreset {
  label: string;
  algorithms: AdminThemeAlgorithm[];
  token?: Record<string, string | number | boolean>;
  components?: Record<string, Record<string, unknown>>;
}

export interface AdminThemeConfig {
  defaultTheme: string;
  allowUserSwitch: boolean;
  presets: Record<string, AdminThemePreset>;
}

export interface AdminBrandingConfig {
  title?: string;
  logo?: string;
  favicon?: string;
}

export interface AdminThemeCustomization {
  primaryColor?: string | null;
  borderRadius?: number | null;
  siderBg?: string | null;
  headerBg?: string | null;
  brandTitle?: string | null;
  brandLogo?: string | null;
}

export interface AdminAppearanceState {
  activeTheme: string;
  customization: AdminThemeCustomization;
}

export interface AdminConfig {
  basePath?: string;
  branding?: AdminBrandingConfig;
  theme?: Partial<AdminThemeConfig>;
}

export interface ResolvedAdminConfig {
  basePath: string;
  branding: AdminBrandingConfig;
  theme: AdminThemeConfig;
}

export interface AuthConfig {
  secret?: string;
  sessionTtlSeconds?: number;
  cookieName?: string;
}

export interface ResolvedAuthConfig {
  secret?: string;
  sessionTtlSeconds: number;
  cookieName: string;
}

export interface LocaleDefinition {
  code: string;
  label: string;
}

export interface LocalizationConfig {
  locales: LocaleDefinition[];
  defaultLocale: string;
  fallback?: boolean;
}

export interface ResolvedLocalizationConfig {
  locales: LocaleDefinition[];
  defaultLocale: string;
  fallback: boolean;
}

export interface RVCMSConfig {
  collections?: CollectionConfig[];
  globals?: GlobalConfig[];
  db: DatabaseAdapter;
  storage?: StorageAdapter;
  email?: EmailAdapter;
  admin?: AdminConfig;
  auth?: AuthConfig;
  localization?: LocalizationConfig;
  webhookFetch?: typeof fetch;
  /**
   * Allow dynamic webhooks stored in the database to target private, loopback,
   * or local network addresses. Defaults to false (SSRF protection enabled).
   */
  allowPrivateWebhookUrls?: boolean;
  /**
   * Enable automatic audit trail logging into the audit_logs system collection.
   * Defaults to true.
   */
  auditLog?: boolean;
  /**
   * Official or custom rvcms plugins that extend config, register lifecycle hooks,
   * or mount custom REST API routes under /api/cms/plugins/<pluginName>/*.
   */
  plugins?: RVCMSPlugin[];
}

export interface ResolvedSchema {
  collections: CollectionConfig[];
  globals: GlobalConfig[];
  collectionMap: ReadonlyMap<string, CollectionConfig>;
  globalMap: ReadonlyMap<string, GlobalConfig>;
  localization?: ResolvedLocalizationConfig;
  plugins?: RVCMSPlugin[];
}

export interface ResolvedConfig extends ResolvedSchema {
  db: DatabaseAdapter;
  storage?: StorageAdapter;
  email?: EmailAdapter;
  admin: ResolvedAdminConfig;
  auth: ResolvedAuthConfig;
  auditLog: boolean;
  webhookFetch?: typeof fetch;
  allowPrivateWebhookUrls: boolean;
  plugins: RVCMSPlugin[];
}
