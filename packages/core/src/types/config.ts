import type { RequestContext } from './access.js';
import type {
  DatabaseAdapter,
  EmailAdapter,
  StorageAdapter,
} from './adapters.js';
import type { RVCMSPlugin } from './plugin.js';
import type { CollectionConfig, GlobalConfig } from './schema.js';
import type { RVCMSSiteTheme } from './site-theme.js';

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

export interface MediaQuotaCheckContext {
  incomingBytes: number;
  currentBytes: number;
  currentAssetCount: number;
  filename: string;
  contentType: string;
  req: RequestContext;
}

export interface MediaQuotaCheckResult {
  allowed: boolean;
  reason?: string;
}

export interface MediaConfig {
  /** Maximum total bytes allowed across all uploaded media assets (e.g. SaaS storage quota). */
  maxTotalBytes?: number;
  /** Optional default per-file size limit in bytes (defaults to 25 MB). */
  maxFileSize?: number;
  /** Optional async quota callback (e.g. enforce plan limits in multi-tenant SaaS). */
  checkQuota?: (
    ctx: MediaQuotaCheckContext,
  ) => Promise<MediaQuotaCheckResult | void> | MediaQuotaCheckResult | void;
}

export interface RVCMSConfig {
  collections?: CollectionConfig[];
  globals?: GlobalConfig[];
  db: DatabaseAdapter;
  storage?: StorageAdapter;
  email?: EmailAdapter;
  media?: MediaConfig;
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
  /**
   * Additional or overridden public site themes (WordPress-style Themes gallery).
   * Built-in DEFAULT_SITE_THEMES are always included unless overridden by ID.
   */
  themes?: RVCMSSiteTheme[];
  /**
   * Default active public site theme ID when none has been selected in the database.
   * Defaults to 'editorial-paper'.
   */
  defaultSiteTheme?: string;
}

export interface ResolvedSchema {
  collections: CollectionConfig[];
  globals: GlobalConfig[];
  collectionMap: ReadonlyMap<string, CollectionConfig>;
  globalMap: ReadonlyMap<string, GlobalConfig>;
  localization?: ResolvedLocalizationConfig;
  plugins?: RVCMSPlugin[];
  siteThemes?: RVCMSSiteTheme[];
}

export interface ResolvedConfig extends ResolvedSchema {
  db: DatabaseAdapter;
  storage?: StorageAdapter;
  email?: EmailAdapter;
  media?: MediaConfig;
  admin: ResolvedAdminConfig;
  auth: ResolvedAuthConfig;
  auditLog: boolean;
  webhookFetch?: typeof fetch;
  allowPrivateWebhookUrls: boolean;
  plugins: RVCMSPlugin[];
  siteThemes: RVCMSSiteTheme[];
  siteThemeMap: ReadonlyMap<string, RVCMSSiteTheme>;
  defaultSiteTheme: string;
}
