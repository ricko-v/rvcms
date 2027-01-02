export {
  ConfigError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RVCMSError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
  type ValidationIssue,
} from './errors.js';

export { field } from './types/fields.js';
export type {
  ArrayField,
  BaseField,
  BlockDefinition,
  BlocksField,
  BooleanField,
  DateField,
  FieldAdminConfig,
  FieldDefinition,
  JsonField,
  MediaField,
  NumberField,
  RelationField,
  RichTextField,
  SelectField,
  SelectOption,
  SlugField,
  TextareaField,
  TextField,
} from './types/fields.js';

export type {
  DocumentStatus,
  FindQuery,
  NormalizedFindQuery,
  PaginatedResult,
  SortDirection,
  SortField,
  SortSpec,
  WhereClause,
  WhereFieldCondition,
  WhereOperator,
} from './types/query.js';

export type {
  AccessControlConfig,
  AccessFn,
  AccessResult,
  AuthUser,
  GlobalAccessControlConfig,
  RequestContext,
  RoleCollectionPermission,
  RoleGlobalPermission,
  RolePermissions,
  SystemPermissionKey,
  UserRole,
} from './types/access.js';
export { SYSTEM_PERMISSION_KEYS } from './types/access.js';

export type {
  MenuAccessVisibility,
  MenuItemNode,
  MenuItemType,
  MenuLocation,
  ResolvedMenu,
} from './types/menu.js';

export type {
  AnalyticsDayPoint,
  AnalyticsSummary,
  AnalyticsTrackInput,
  MediaUsageRef,
} from './engine/rvcms.js';

export type {
  FormFieldDefinition,
  FormFieldType,
  FormSubmissionStatus,
  FormSubmitResult,
  FullBackupSnapshot,
  GlobalSearchHit,
  PublicFormDefinition,
  ResolvedRedirect,
  RestoreBackupResult,
  SyncMenuResult,
  SystemDiagnosticsSummary,
} from './types/form.js';

export type {
  CollectionHookArgs,
  CollectionHookFn,
  CollectionHookOperation,
  CollectionHooks,
  GlobalHookArgs,
  GlobalHookFn,
  GlobalHookOperation,
  GlobalHooks,
} from './types/hooks.js';

export type {
  BaseDocument,
  CollectionAdminConfig,
  CollectionConfig,
  CollectionVersionsConfig,
  GlobalAdminConfig,
  GlobalConfig,
} from './types/schema.js';

export type {
  DatabaseAdapter,
  DatabaseDialect,
  EmailAdapter,
  EmailAttachment,
  EmailMessage,
  EmailProvider,
  EmailSendResult,
  PresignedUploadInput,
  PresignedUploadResult,
  StorageAdapter,
  StorageBody,
  StorageProvider,
  StorageUploadInput,
  StorageUploadResult,
  StorageUrlOptions,
} from './types/adapters.js';

export type {
  AdminAppearanceState,
  AdminBrandingConfig,
  AdminConfig,
  AdminThemeAlgorithm,
  AdminThemeConfig,
  AdminThemeCustomization,
  AdminThemePreset,
  AuthConfig,
  LocaleDefinition,
  LocalizationConfig,
  ResolvedAdminConfig,
  MediaConfig,
  MediaQuotaCheckContext,
  MediaQuotaCheckResult,
  ResolvedAuthConfig,
  ResolvedConfig,
  ResolvedLocalizationConfig,
  ResolvedSchema,
  RVCMSConfig,
} from './types/config.js';

export {
  DEFAULT_THEME_PRESETS,
  defineConfig,
  resolveConfig,
} from './schema/config.js';

export {
  SYSTEM_COLLECTION_SLUGS,
  SYSTEM_COLLECTIONS,
} from './schema/system-collections.js';

export {
  buildCollectionSchema,
  buildFieldsSchema,
  buildGlobalSchema,
  validateWithSchema,
  type BuildFieldsSchemaOptions,
} from './validation/zod-generator.js';

export {
  matchesWhere,
  mergeWhereClauses,
  normalizeFindQuery,
  normalizeSort,
} from './query/normalize.js';

export { slugify } from './utils/slugify.js';

export {
  escapeCsvCell,
  parseCsvMatrix,
  parseCsvToRecords,
  serializeDocumentsToCsv,
} from './utils/csv.js';

export { MemoryDatabaseAdapter } from './adapters/memory-db.js';

export {
  ADMIN_SETTINGS_GLOBAL_KEY,
  createRVCMS,
  normalizeRedirectPath,
  RVCMS,
  SITE_THEME_GLOBAL_KEY,
  type AuditLogInput,
  type CollectionPermissions,
  type DynamicWebhookEvent,
  type GlobalPermissions,
  type ImportDocumentError,
  type ImportDocumentsOptions,
  type ImportDocumentsResult,
  type OperationOptions,
  type PublishScheduledResult,
  type SchemaCollectionSummary,
  type SchemaGlobalSummary,
  type SchemaSummary,
  type UserPermissionsMap,
} from './engine/rvcms.js';

export {
  AuthService,
  type ActiveSessionSummary,
  type AuthSessionResult,
  type ChangePasswordInput,
  type CreateApiKeyInput,
  type CreateApiKeyResult,
  type CreateUserInput,
  type LoginInput,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
  type SetupAdminInput,
  type TwoFactorSetupResult,
} from './auth/auth-service.js';

export {
  buildOtpAuthUri,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from './auth/totp.js';

export {
  generateApiKey,
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
  type GeneratedApiKey,
} from './auth/crypto.js';

export {
  generateStorageKey,
  MediaService,
  type MediaConfirmInput,
  type MediaPresignInput,
  type MediaUploadInput,
} from './media/media-service.js';

export {
  generateTypesFromSchema,
  type GenerateTypesOptions,
} from './codegen/type-generator.js';

export {
  assertPublicWebhookDns,
  isPrivateIpAddress,
  sanitizeRelativeRedirect,
  validateSafeRedirectUrl,
  validateWebhookUrl,
} from './security/url-safety.js';

export {
  generateOpenApiSpec,
  type OpenApiGeneratorOptions,
} from './codegen/openapi-generator.js';

export {
  createGlobalWebhookHooks,
  createWebhookHooks,
  signWebhookPayload,
  verifyWebhookSignature,
  type WebhookEventPayload,
  type WebhookEventType,
  type WebhookHooksOptions,
} from './hooks/webhooks.js';

export {
  ConsoleEmailAdapter,
  consoleEmailAdapter,
  type ConsoleEmailAdapterOptions,
  type RecordedEmailMessage,
} from './adapters/console-email.js';

export {
  EmailService,
  type PasswordResetEmailInput,
  type UserInviteEmailInput,
} from './email/email-service.js';

export type {
  RVCMSPlugin,
  RVCMSPluginHttpMethod,
  RVCMSPluginRoute,
  RVCMSPluginRouteContext,
  RVCMSPluginRouteSummary,
  RVCMSPluginSummary,
} from './types/plugin.js';

export {
  definePlugin,
  matchPluginRoute,
  normalizePluginRoutePath,
} from './plugins/define-plugin.js';

export {
  seoFieldsPlugin,
  type SeoFieldsPluginOptions,
} from './plugins/seo-fields-plugin.js';

export {
  estimateReadingTimeMinutes,
  extractPlainTextForReadingTime,
  readingTimePlugin,
  type ReadingTimePluginOptions,
} from './plugins/reading-time-plugin.js';

export {
  aiAssistantPlugin,
  extractDocumentTextForAi,
  parseAiJsonObject,
  sanitizeAiBlockStyle,
  sanitizeGeneratedBlocks,
  sanitizeGeneratedSchema,
  type AiAssistantPluginOptions,
  type AiCompletionRequest,
  type AiContentLength,
  type AiContentMode,
  type AiContentTone,
  type AiEditBlockResult,
  type AiGenerateBlocksResult,
  type AiGeneratedCollectionSchema,
  type AiGeneratedSchemaField,
  type AiGenerateContentResult,
  type AiGenerateSchemaResult,
  type AiGenerateSeoResult,
  type AiGenerateThemeResult,
  type AiProviderKind,
  type AiQuotaAction,
  type AiQuotaCheckContext,
  type AiQuotaCheckResult,
  type AiStatusResult,
  type AiSummarizeResult,
  type AiTranslateResult,
  type AiUsageHookContext,
} from './plugins/ai-assistant-plugin.js';

export {
  appendTipTapDocs,
  markdownToTipTapDoc,
  tipTapDocToMarkdown,
  type TipTapDoc,
  type TipTapMark,
  type TipTapNode,
} from './plugins/tiptap-markdown.js';

export type {
  ResolvedSiteTheme,
  ResolvedSiteThemeLayout,
  RVCMSSiteTheme,
  SiteThemeCardStyle,
  SiteThemeCategory,
  SiteThemeColorMode,
  SiteThemeCustomization,
  SiteThemeFontPairing,
  SiteThemeFooterStyle,
  SiteThemeHeaderStyle,
  SiteThemeHeroStyle,
  SiteThemeLayout,
  SiteThemePresetExport,
  SiteThemePreviewMeta,
  SiteThemeSectionLayout,
  SiteThemeSettingField,
  SiteThemeSettingOption,
  SiteThemeSettingType,
  SiteThemeState,
  SiteThemeSummary,
  SiteThemeTokens,
} from './types/site-theme.js';

export {
  defineTheme,
  getSiteThemeDarkTokens,
  getSiteThemeLightTokens,
  resolveSiteTheme,
  sanitizeSiteThemeCustomization,
  SITE_THEME_CARD_STYLES,
  SITE_THEME_CATEGORIES,
  SITE_THEME_COLOR_MODES,
  SITE_THEME_FONT_PAIRINGS,
  SITE_THEME_FOOTER_STYLES,
  SITE_THEME_HEADER_STYLES,
  SITE_THEME_HEX_REGEX,
  SITE_THEME_HERO_STYLES,
  SITE_THEME_ID_REGEX,
  SITE_THEME_SECTION_LAYOUTS,
} from './themes/define-theme.js';

export {
  boutiqueCommerceTheme,
  cleanCorporateTheme,
  DEFAULT_SITE_THEMES,
  editorialPaperTheme,
  saasObsidianTheme,
  swissStudioTheme,
} from './themes/built-in-themes.js';
