import type {
  ActiveSessionSummary,
  AdminAppearanceState,
  AdminThemeCustomization,
  AiContentLength,
  AiContentMode,
  AiContentTone,
  AiEditBlockResult,
  AiGenerateBlocksResult,
  AiGenerateContentResult,
  AiGenerateSchemaResult,
  AiGenerateSeoResult,
  AiGenerateThemeResult,
  AiStatusResult,
  AiSummarizeResult,
  AiTranslateResult,
  AnalyticsSummary,
  AuthUser,
  BaseDocument,
  DocumentStatus,
  FormSubmitResult,
  FullBackupSnapshot,
  GlobalSearchHit,
  ImportDocumentsResult,
  MediaUsageRef,
  MenuLocation,
  PaginatedResult,
  PresignedUploadResult,
  ResolvedMenu,
  ResolvedRedirect,
  ResolvedSiteTheme,
  RestoreBackupResult,
  SchemaSummary,
  SiteThemeCustomization,
  SiteThemePresetExport,
  SiteThemeSummary,
  SyncMenuResult,
  SystemDiagnosticsSummary,
  TwoFactorSetupResult,
  UserPermissionsMap,
  UserRole,
  ValidationIssue,
  WhereClause,
} from '@rvcms/core';

export interface AdminSchemaResponse extends SchemaSummary {
  admin: SchemaSummary['admin'] & {
    customization?: AdminThemeCustomization;
  };
  needsSetup: boolean;
}

export interface SiteThemesResponse {
  themes: SiteThemeSummary[];
  activeThemeId: string;
  customizationsByTheme: Record<string, SiteThemeCustomization>;
  resolved: ResolvedSiteTheme;
}

export interface AuthMeResponse {
  user: AuthUser | null;
  needsSetup: boolean;
  permissions?: UserPermissionsMap;
}

export interface AuthSessionResponse {
  user: AuthUser;
  expiresAt: string;
}

export interface ApiListParams {
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
  status?: DocumentStatus | 'all';
  where?: WhereClause;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  locale?: string;
}

export interface UploadMediaMeta {
  alt?: string;
  caption?: string;
  folder?: string;
}

export class ApiRequestError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly issues: ValidationIssue[];

  constructor(
    message: string,
    code = 'API_ERROR',
    status = 500,
    issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export class RVCMSApiClient {
  public readonly basePath: string;

  constructor(basePath = '/api/cms') {
    this.basePath = basePath.replace(/\/+$/, '');
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const res = await fetch(`${this.basePath}${path}`, {
      credentials: 'include',
      ...init,
    });

    let payload: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!res.ok) {
      const errObj =
        payload && typeof payload === 'object' && 'error' in payload
          ? (payload as {
              error?: {
                code?: string;
                message?: string;
                details?: { issues?: ValidationIssue[] };
              };
            }).error
          : undefined;
      throw new ApiRequestError(
        errObj?.message ?? `Request failed with status ${res.status}`,
        errObj?.code ?? 'API_ERROR',
        res.status,
        Array.isArray(errObj?.details?.issues) ? errObj.details.issues : [],
      );
    }

    return payload as T;
  }

  getSchema(): Promise<AdminSchemaResponse> {
    return this.request<AdminSchemaResponse>('/schema');
  }

  me(): Promise<AuthMeResponse> {
    return this.request<AuthMeResponse>('/auth/me');
  }

  setup(input: {
    email: string;
    password: string;
    name?: string;
  }): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  login(input: {
    email: string;
    password: string;
    totpCode?: string;
  }): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  listSessions(): Promise<{ sessions: ActiveSessionSummary[] }> {
    return this.request<{ sessions: ActiveSessionSummary[] }>('/auth/sessions');
  }

  revokeSession(id: string): Promise<{ revoked: boolean }> {
    return this.request<{ revoked: boolean }>(
      `/auth/sessions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  revokeOtherSessions(): Promise<{ revoked: number }> {
    return this.request<{ revoked: number }>('/auth/sessions/revoke-others', {
      method: 'POST',
    });
  }

  setupTwoFactor(): Promise<TwoFactorSetupResult> {
    return this.request<TwoFactorSetupResult>('/auth/2fa/setup', {
      method: 'POST',
    });
  }

  enableTwoFactor(input: {
    secret: string;
    code: string;
  }): Promise<{ enabled: true }> {
    return this.request<{ enabled: true }>('/auth/2fa/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  disableTwoFactor(input: {
    password: string;
    code?: string;
  }): Promise<{ enabled: false }> {
    return this.request<{ enabled: false }>('/auth/2fa/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  logout(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  }

  forgotPassword(email: string): Promise<{
    ok: boolean;
    emailConfigured: boolean;
  }> {
    return this.request('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  }

  resetPassword(input: { token: string; password: string }): Promise<{ ok: boolean }> {
    return this.request('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean }> {
    return this.request('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  listDocs<T extends BaseDocument = BaseDocument>(
    slug: string,
    params: ApiListParams = {},
  ): Promise<PaginatedResult<T>> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.sort) search.set('sort', params.sort);
    if (params.search) search.set('search', params.search);
    if (params.status) search.set('status', params.status);
    if (params.where) search.set('where', JSON.stringify(params.where));
    if (params.includeDeleted) search.set('includeDeleted', 'true');
    if (params.onlyDeleted) search.set('onlyDeleted', 'true');
    if (params.locale) search.set('locale', params.locale);
    const qs = search.toString();
    return this.request<PaginatedResult<T>>(
      `/collections/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`,
    );
  }

  getDoc<T extends BaseDocument = BaseDocument>(
    slug: string,
    id: string,
    options?: { locale?: string },
  ): Promise<T> {
    const qs = options?.locale
      ? `?locale=${encodeURIComponent(options.locale)}`
      : '';
    return this.request<T>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}${qs}`,
    );
  }

  createDoc<T extends BaseDocument = BaseDocument>(
    slug: string,
    data: Record<string, unknown>,
    options?: { locale?: string },
  ): Promise<T> {
    const qs = options?.locale
      ? `?locale=${encodeURIComponent(options.locale)}`
      : '';
    return this.request<T>(`/collections/${encodeURIComponent(slug)}${qs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateDoc<T extends BaseDocument = BaseDocument>(
    slug: string,
    id: string,
    data: Record<string, unknown>,
    options?: { locale?: string },
  ): Promise<T> {
    const qs = options?.locale
      ? `?locale=${encodeURIComponent(options.locale)}`
      : '';
    return this.request<T>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}${qs}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  deleteDoc(
    slug: string,
    id: string,
    options?: { force?: boolean },
  ): Promise<{ deleted: boolean }> {
    const qs = options?.force ? '?force=true' : '';
    return this.request<{ deleted: boolean }>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}${qs}`,
      { method: 'DELETE' },
    );
  }

  restoreDoc<T extends BaseDocument = BaseDocument>(
    slug: string,
    id: string,
  ): Promise<T> {
    return this.request<T>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/restore`,
      { method: 'POST' },
    );
  }

  duplicateDoc<T extends BaseDocument = BaseDocument>(
    slug: string,
    id: string,
  ): Promise<T> {
    return this.request<T>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST' },
    );
  }

  listRevisions(
    slug: string,
    id: string,
    params: { page?: number; limit?: number } = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    const qs = search.toString();
    return this.request<PaginatedResult<BaseDocument>>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/revisions${qs ? `?${qs}` : ''}`,
    );
  }

  restoreRevision<T extends BaseDocument = BaseDocument>(
    slug: string,
    id: string,
    revisionId: string,
  ): Promise<T> {
    return this.request<T>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/revisions/${encodeURIComponent(revisionId)}/restore`,
      { method: 'POST' },
    );
  }

  getExportUrl(
    slug: string,
    format: 'json' | 'csv',
    params: Pick<ApiListParams, 'search' | 'status' | 'where'> = {},
  ): string {
    const search = new URLSearchParams({ format });
    if (params.search) search.set('search', params.search);
    if (params.status) search.set('status', params.status);
    if (params.where) search.set('where', JSON.stringify(params.where));
    return `${this.basePath}/collections/${encodeURIComponent(slug)}/export?${search.toString()}`;
  }

  importDocs(
    slug: string,
    input: {
      file?: File;
      csv?: string;
      docs?: Record<string, unknown>[];
      mode?: 'create' | 'upsert';
    },
  ): Promise<ImportDocumentsResult> {
    const mode = input.mode ?? 'create';
    if (input.file) {
      const formData = new FormData();
      formData.append('file', input.file);
      formData.append('mode', mode);
      return this.request<ImportDocumentsResult>(
        `/collections/${encodeURIComponent(slug)}/import?mode=${mode}`,
        { method: 'POST', body: formData },
      );
    }
    return this.request<ImportDocumentsResult>(
      `/collections/${encodeURIComponent(slug)}/import?mode=${mode}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(input.csv !== undefined ? { csv: input.csv } : {}),
          ...(input.docs !== undefined ? { docs: input.docs } : {}),
        }),
      },
    );
  }

  listActivity(
    params: ApiListParams = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.sort) search.set('sort', params.sort);
    if (params.search) search.set('search', params.search);
    if (params.where) search.set('where', JSON.stringify(params.where));
    const qs = search.toString();
    return this.request<PaginatedResult<BaseDocument>>(
      `/activity${qs ? `?${qs}` : ''}`,
    );
  }

  globalSearch(
    q: string,
    limit = 5,
  ): Promise<{ query: string; results: GlobalSearchHit[] }> {
    const search = new URLSearchParams({ q, limit: String(limit) });
    return this.request<{ query: string; results: GlobalSearchHit[] }>(
      `/search?${search.toString()}`,
    );
  }

  getGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
    options?: { locale?: string },
  ): Promise<T> {
    const qs = options?.locale
      ? `?locale=${encodeURIComponent(options.locale)}`
      : '';
    return this.request<T>(`/globals/${encodeURIComponent(slug)}${qs}`);
  }

  updateGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
    data: Record<string, unknown>,
    options?: { locale?: string },
  ): Promise<T> {
    const qs = options?.locale
      ? `?locale=${encodeURIComponent(options.locale)}`
      : '';
    return this.request<T>(`/globals/${encodeURIComponent(slug)}${qs}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  publishDueScheduled(): Promise<{
    published: Array<{ collection: string; id: string }>;
  }> {
    return this.request('/publish-scheduled', { method: 'POST' });
  }

  listWebhooks(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/webhooks?limit=100');
  }

  createWebhook(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateWebhook(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/webhooks/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  deleteWebhook(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/webhooks/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  testWebhook(id: string): Promise<{
    ok: boolean;
    status: number | null;
    error?: string;
  }> {
    return this.request(`/webhooks/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    });
  }

  listRoles(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/roles?limit=100');
  }

  createRole(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateRole(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(`/roles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  deleteRole(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/roles/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  listMenus(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/menus?limit=100');
  }

  createMenu(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateMenu(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(`/menus/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  deleteMenu(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/menus/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  seedDefaultMenus(): Promise<{ created: string[] }> {
    return this.request<{ created: string[] }>('/menus/seed-defaults', {
      method: 'POST',
    });
  }

  syncMenu(id: string): Promise<SyncMenuResult> {
    return this.request<SyncMenuResult>(
      `/menus/${encodeURIComponent(id)}/sync`,
      { method: 'POST' },
    );
  }

  listForms(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/forms?limit=100');
  }

  createForm(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/forms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateForm(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(`/forms/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  deleteForm(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/forms/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  listFormSubmissions(
    formId: string,
    params: { page?: number; limit?: number; status?: string } = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.status && params.status !== 'all') {
      search.set('status', params.status);
    }
    const qs = search.toString();
    return this.request<PaginatedResult<BaseDocument>>(
      `/forms/${encodeURIComponent(formId)}/submissions${qs ? `?${qs}` : ''}`,
    );
  }

  updateFormSubmission(
    formId: string,
    submissionId: string,
    data: { status: string },
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/forms/${encodeURIComponent(formId)}/submissions/${encodeURIComponent(submissionId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  deleteFormSubmission(
    formId: string,
    submissionId: string,
  ): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/forms/${encodeURIComponent(formId)}/submissions/${encodeURIComponent(submissionId)}`,
      { method: 'DELETE' },
    );
  }

  getFormSubmissionsExportUrl(formId: string, status?: string): string {
    const search = new URLSearchParams({ format: 'csv' });
    if (status && status !== 'all') search.set('status', status);
    return `${this.basePath}/forms/${encodeURIComponent(formId)}/submissions?${search.toString()}`;
  }

  submitPublicForm(
    slug: string,
    data: Record<string, unknown>,
  ): Promise<FormSubmitResult> {
    return this.request<FormSubmitResult>(
      `/forms/${encodeURIComponent(slug)}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  listRedirects(
    params: ApiListParams = {},
  ): Promise<PaginatedResult<BaseDocument>> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.search) search.set('search', params.search);
    if (params.sort) search.set('sort', params.sort);
    const qs = search.toString();
    return this.request<PaginatedResult<BaseDocument>>(
      `/redirects${qs ? `?${qs}` : ''}`,
    );
  }

  createRedirect(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/redirects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateRedirect(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/redirects/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  deleteRedirect(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/redirects/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  resolveRedirect(
    path: string,
    track = false,
  ): Promise<ResolvedRedirect> {
    const search = new URLSearchParams({
      path,
      track: track ? 'true' : 'false',
    });
    return this.request<ResolvedRedirect>(
      `/redirects/resolve?${search.toString()}`,
    );
  }

  listContentTypes(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/content-types');
  }

  createContentType(data: Record<string, unknown>): Promise<BaseDocument> {
    return this.request<BaseDocument>('/content-types', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  updateContentType(
    id: string,
    data: Record<string, unknown>,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/content-types/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
  }

  deleteContentType(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/content-types/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  listComments(
    slug: string,
    docId: string,
  ): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(docId)}/comments`,
    );
  }

  addComment(
    slug: string,
    docId: string,
    body: string,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(docId)}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      },
    );
  }

  toggleCommentResolved(
    slug: string,
    docId: string,
    commentId: string,
    resolved: boolean,
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(docId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolved }),
      },
    );
  }

  deleteComment(
    slug: string,
    docId: string,
    commentId: string,
  ): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(docId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' },
    );
  }

  getSystemDiagnostics(): Promise<SystemDiagnosticsSummary> {
    return this.request<SystemDiagnosticsSummary>('/system/diagnostics');
  }

  getSystemBackupUrl(): string {
    return `${this.basePath}/system/backup`;
  }

  restoreSystemBackup(
    snapshot: FullBackupSnapshot | Record<string, unknown>,
    dryRun = false,
  ): Promise<RestoreBackupResult> {
    return this.request<RestoreBackupResult>('/system/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, dryRun }),
    });
  }

  resolveMenus(
    params: { location?: MenuLocation; slug?: string } = {},
  ): Promise<{ menus: ResolvedMenu[] }> {
    const search = new URLSearchParams();
    if (params.location) search.set('location', params.location);
    if (params.slug) search.set('slug', params.slug);
    const qs = search.toString();
    return this.request<{ menus: ResolvedMenu[] }>(
      `/menus/resolve${qs ? `?${qs}` : ''}`,
    );
  }

  listApiKeys(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/api-keys?limit=100');
  }

  createApiKey(input: {
    name: string;
    role: UserRole;
    expiresAt?: string;
  }): Promise<{ apiKey: Record<string, unknown>; rawKey: string }> {
    return this.request<{ apiKey: Record<string, unknown>; rawKey: string }>(
      '/api-keys',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  }

  revokeApiKey(id: string): Promise<{ revoked: boolean }> {
    return this.request<{ revoked: boolean }>(
      `/api-keys/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  listUsers(): Promise<PaginatedResult<BaseDocument>> {
    return this.request<PaginatedResult<BaseDocument>>('/users?limit=100');
  }

  createUser(input: {
    email: string;
    password: string;
    name?: string;
    role: UserRole;
    sendInvite?: boolean;
  }): Promise<{ user: AuthUser; inviteSent: boolean }> {
    return this.request<{ user: AuthUser; inviteSent: boolean }>('/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  updateUser(
    id: string,
    patch: { name?: string; role?: UserRole },
  ): Promise<BaseDocument> {
    return this.request<BaseDocument>(`/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  }

  deleteUser(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/users/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  verifyEmail(): Promise<{
    configured: boolean;
    ok: boolean;
    provider: string | null;
    name: string | null;
  }> {
    return this.request('/email/verify');
  }

  sendTestEmail(to: string): Promise<{
    ok: boolean;
    messageId: string;
    provider: string | null;
  }> {
    return this.request('/email/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to }),
    });
  }

  setTheme(theme: string): Promise<AdminAppearanceState> {
    return this.updateAdminAppearance({ theme });
  }

  updateAdminAppearance(input: {
    theme?: string;
    customization?: AdminThemeCustomization;
    resetCustomization?: boolean;
  }): Promise<AdminAppearanceState> {
    return this.request<AdminAppearanceState>('/theme', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  async uploadMedia(
    file: File,
    meta: UploadMediaMeta = {},
    supportsPresign = false,
  ): Promise<BaseDocument> {
    if (supportsPresign) {
      const presigned = await this.request<PresignedUploadResult>(
        '/media/presign',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            folder: meta.folder,
          }),
        },
      );

      const uploadRes = await fetch(presigned.uploadUrl, {
        method: presigned.method,
        headers: presigned.headers,
        body: file,
      });

      if (!uploadRes.ok) {
        throw new ApiRequestError(
          `Direct upload to storage failed (${uploadRes.status})`,
          'STORAGE_UPLOAD_FAILED',
          uploadRes.status,
        );
      }

      return this.request<BaseDocument>('/media/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: presigned.key,
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          alt: meta.alt,
          caption: meta.caption,
        }),
      });
    }

    const formData = new FormData();
    formData.append('file', file);
    if (meta.alt) formData.append('alt', meta.alt);
    if (meta.caption) formData.append('caption', meta.caption);
    if (meta.folder) formData.append('folder', meta.folder);

    return this.request<BaseDocument>('/media/upload', {
      method: 'POST',
      body: formData,
    });
  }

  deleteMedia(id: string): Promise<{ deleted: boolean }> {
    return this.request<{ deleted: boolean }>(
      `/media/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  getAnalyticsSummary(days = 14): Promise<AnalyticsSummary> {
    return this.request<AnalyticsSummary>(
      `/analytics/summary?days=${encodeURIComponent(String(days))}`,
    );
  }

  getMediaUsages(id: string): Promise<{ usages: MediaUsageRef[] }> {
    return this.request<{ usages: MediaUsageRef[] }>(
      `/media/${encodeURIComponent(id)}/usages`,
    );
  }

  getAiStatus(): Promise<AiStatusResult> {
    return this.request<AiStatusResult>('/plugins/ai-assistant/status');
  }

  aiGenerateSeo(body: {
    title?: string;
    excerpt?: string;
    content?: unknown;
    locale?: string;
    siteName?: string;
  }): Promise<AiGenerateSeoResult> {
    return this.request<AiGenerateSeoResult>(
      '/plugins/ai-assistant/generate-seo',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  aiSummarizeExcerpt(body: {
    title?: string;
    content?: unknown;
    locale?: string;
    maxLength?: number;
  }): Promise<AiSummarizeResult> {
    return this.request<AiSummarizeResult>('/plugins/ai-assistant/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  aiGenerateContent(body: {
    mode?: AiContentMode;
    prompt?: string;
    title?: string;
    existingContent?: unknown;
    tone?: AiContentTone;
    length?: AiContentLength;
    locale?: string;
  }): Promise<AiGenerateContentResult> {
    return this.request<AiGenerateContentResult>(
      '/plugins/ai-assistant/generate-content',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  aiGenerateBlocks(body: {
    collection: string;
    field: string;
    prompt: string;
    title?: string;
    tone?: AiContentTone;
    locale?: string;
    selectedBlockTypes?: string[];
    maxBlocks?: number;
  }): Promise<AiGenerateBlocksResult> {
    return this.request<AiGenerateBlocksResult>(
      '/plugins/ai-assistant/generate-blocks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  aiEditBlock(body: {
    collection: string;
    field: string;
    block: Record<string, unknown>;
    prompt: string;
    tone?: AiContentTone;
    locale?: string;
  }): Promise<AiEditBlockResult> {
    return this.request<AiEditBlockResult>(
      '/plugins/ai-assistant/edit-block',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  aiTranslateFields(body: {
    fields?: Record<string, string>;
    richTextFields?: Record<string, unknown>;
    sourceLocale: string;
    targetLocale: string;
    targetLocaleLabel?: string;
  }): Promise<AiTranslateResult> {
    return this.request<AiTranslateResult>('/plugins/ai-assistant/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  aiGenerateTheme(body: {
    prompt: string;
    currentThemeId?: string;
    siteName?: string;
  }): Promise<AiGenerateThemeResult> {
    return this.request<AiGenerateThemeResult>(
      '/plugins/ai-assistant/generate-theme',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  aiGenerateSchema(body: {
    prompt: string;
    mode: 'create' | 'extend';
    locale?: string;
    existingCollection?: {
      slug?: string;
      label?: string;
      fields?: Array<{ name: string; type?: string }>;
    };
  }): Promise<AiGenerateSchemaResult> {
    return this.request<AiGenerateSchemaResult>(
      '/plugins/ai-assistant/generate-schema',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  }

  getSiteThemes(previewThemeId?: string): Promise<SiteThemesResponse> {
    const qs = previewThemeId
      ? `?theme=${encodeURIComponent(previewThemeId)}`
      : '';
    return this.request<SiteThemesResponse>(`/site-themes${qs}`);
  }

  updateSiteTheme(body: {
    activeThemeId?: string;
    themeId?: string;
    customization?: SiteThemeCustomization;
    resetCustomization?: boolean;
    resetAll?: boolean;
  }): Promise<SiteThemesResponse> {
    return this.request<SiteThemesResponse>('/site-themes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  exportSiteThemePreset(themeId?: string): Promise<SiteThemePresetExport> {
    const qs = themeId ? `?theme=${encodeURIComponent(themeId)}` : '';
    return this.request<SiteThemePresetExport>(`/site-themes/export${qs}`);
  }

  importSiteThemePreset(
    payload: Record<string, unknown>,
  ): Promise<SiteThemesResponse> {
    return this.request<SiteThemesResponse>('/site-themes/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }
}
