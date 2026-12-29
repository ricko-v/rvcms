export type RVCMSDocumentStatus = 'draft' | 'published';

export interface RVCMSBaseDocument {
  id: string;
  status?: RVCMSDocumentStatus;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  [key: string]: unknown;
}

export interface RVCMSPaginatedResult<TDoc = RVCMSBaseDocument> {
  docs: TDoc[];
  totalDocs: number;
  limit: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface RVCMSMenuItemNode {
  id: string;
  label: string;
  type: 'group' | 'collection' | 'global' | 'system' | 'custom';
  target?: string;
  icon?: string;
  order?: number;
  openInNewTab?: boolean;
  badge?: string;
  description?: string;
  visibility?: 'public' | 'authenticated' | 'roles';
  roles?: string[];
  children?: RVCMSMenuItemNode[];
}

export interface RVCMSFormField {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'email' | 'textarea' | 'number' | 'select' | 'checkbox';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface RVCMSPublicForm {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  fields: RVCMSFormField[];
  submitLabel: string;
  successMessage: string;
  honeypotField?: string | null;
}

export interface RVCMSFormSubmitResult {
  ok: true;
  id: string | null;
  message: string;
  spamFiltered?: boolean;
}

export type RVCMSResolvedRedirect =
  | {
      matched: true;
      id: string;
      fromPath: string;
      toUrl: string;
      statusCode: 301 | 302;
    }
  | { matched: false };

export interface RVCMSResolvedMenu {
  id: string;
  name: string;
  slug: string;
  location: 'admin' | 'frontend';
  description?: string;
  items: RVCMSMenuItemNode[];
}

export interface RVCMSValidationIssue {
  path: string;
  message: string;
  code?: string;
}

export class RVCMSClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly issues?: RVCMSValidationIssue[];
  public readonly details?: Record<string, unknown>;

  constructor(args: {
    message: string;
    code: string;
    status: number;
    details?: Record<string, unknown>;
  }) {
    super(args.message);
    this.name = 'RVCMSClientError';
    this.code = args.code;
    this.status = args.status;
    this.details = args.details;
    const rawIssues = args.details?.issues;
    if (Array.isArray(rawIssues)) {
      this.issues = rawIssues as RVCMSValidationIssue[];
    }
  }
}

export interface RVCMSFindParams {
  page?: number;
  limit?: number;
  sort?: string | string[];
  search?: string;
  status?: RVCMSDocumentStatus | 'all';
  where?: Record<string, unknown>;
  populate?: string[] | boolean;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  locale?: string;
}

export interface RVCMSReadOptions {
  populate?: string[] | boolean;
  locale?: string;
}

export interface RVCMSLocaleOptions {
  locale?: string;
}

export interface RVCMSDeleteOptions {
  force?: boolean;
}

export interface RVCMSRevisionsOptions {
  page?: number;
  limit?: number;
}

export type RVCMSRequestCredentials = 'include' | 'omit' | 'same-origin';

export interface RVCMSClientOptions {
  baseUrl: string;
  apiKey?: string;
  headers?: Record<string, string>;
  defaultLocale?: string;
  credentials?: RVCMSRequestCredentials;
  fetch?: typeof globalThis.fetch;
}

export interface RVCMSSchemaMap {
  collections?: Record<string, Record<string, unknown>>;
  globals?: Record<string, Record<string, unknown>>;
}

export interface RVCMSCollectionClient<TDoc = RVCMSBaseDocument> {
  find(params?: RVCMSFindParams): Promise<RVCMSPaginatedResult<TDoc>>;
  findById(id: string, options?: RVCMSReadOptions): Promise<TDoc>;
  create(
    data: Partial<TDoc> & Record<string, unknown>,
    options?: RVCMSLocaleOptions,
  ): Promise<TDoc>;
  update(
    id: string,
    data: Partial<TDoc> & Record<string, unknown>,
    options?: RVCMSLocaleOptions,
  ): Promise<TDoc>;
  delete(id: string, options?: RVCMSDeleteOptions): Promise<{ deleted: boolean }>;
  restore(id: string): Promise<TDoc>;
  duplicate(id: string): Promise<TDoc>;
  revisions(
    id: string,
    options?: RVCMSRevisionsOptions,
  ): Promise<RVCMSPaginatedResult<RVCMSBaseDocument>>;
  restoreRevision(id: string, revisionId: string): Promise<TDoc>;
}

export interface RVCMSGlobalClient<TDoc = Record<string, unknown>> {
  get(options?: RVCMSLocaleOptions): Promise<TDoc>;
  update(
    data: Partial<TDoc> & Record<string, unknown>,
    options?: RVCMSLocaleOptions,
  ): Promise<TDoc>;
}

export interface RVCMSHealthResponse {
  ok: boolean;
  db: string;
  storage: string | null;
  email: string | null;
}

export interface RVCMSClient<TSchema extends RVCMSSchemaMap = RVCMSSchemaMap> {
  collection<
    TSlug extends keyof NonNullable<TSchema['collections']> & string,
  >(
    slug: TSlug,
  ): RVCMSCollectionClient<
    RVCMSBaseDocument & NonNullable<TSchema['collections']>[TSlug]
  >;
  collection<TDoc extends RVCMSBaseDocument = RVCMSBaseDocument>(
    slug: string,
  ): RVCMSCollectionClient<TDoc>;

  global<TSlug extends keyof NonNullable<TSchema['globals']> & string>(
    slug: TSlug,
  ): RVCMSGlobalClient<NonNullable<TSchema['globals']>[TSlug]>;
  global<TDoc extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
  ): RVCMSGlobalClient<TDoc>;

  menus: {
    resolve(params?: {
      location?: 'admin' | 'frontend';
      slug?: string;
    }): Promise<{ menus: RVCMSResolvedMenu[] }>;
  };

  forms: {
    get(slug: string): Promise<RVCMSPublicForm>;
    submit(
      slug: string,
      data: Record<string, unknown>,
    ): Promise<RVCMSFormSubmitResult>;
  };

  redirects: {
    resolve(
      path: string,
      options?: { trackHit?: boolean },
    ): Promise<RVCMSResolvedRedirect>;
  };

  health(): Promise<RVCMSHealthResponse>;
  schema(): Promise<Record<string, unknown>>;
  openapi(): Promise<Record<string, unknown>>;
}

function serializePopulate(populate: string[] | boolean | undefined): string | undefined {
  if (populate === undefined) return undefined;
  if (populate === true) return 'true';
  if (populate === false) return 'false';
  return populate.length > 0 ? populate.join(',') : undefined;
}

export function createRVCMSClient<
  TSchema extends RVCMSSchemaMap = RVCMSSchemaMap,
>(options: RVCMSClientOptions): RVCMSClient<TSchema> {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;

  const request = async <T>(
    path: string,
    init?: RequestInit,
    query?: URLSearchParams,
  ): Promise<T> => {
    const qs = query?.toString();
    const url = `${baseUrl}${path}${qs ? `?${qs}` : ''}`;

    const headers = new Headers(options.headers);
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headers.set(key, value);
      });
    }
    if (options.apiKey && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${options.apiKey}`);
    }
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetchFn(url, {
      ...init,
      headers,
      ...(options.credentials ? { credentials: options.credentials } : {}),
    });

    const text = await res.text();
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!res.ok) {
      const errObj =
        payload && typeof payload === 'object'
          ? (payload as {
              error?: {
                code?: unknown;
                message?: unknown;
                details?: Record<string, unknown>;
              };
            }).error
          : undefined;
      throw new RVCMSClientError({
        status: res.status,
        code:
          typeof errObj?.code === 'string'
            ? errObj.code
            : `HTTP_${res.status}`,
        message:
          typeof errObj?.message === 'string'
            ? errObj.message
            : res.statusText || `Request failed with status ${res.status}`,
        details:
          errObj?.details && typeof errObj.details === 'object'
            ? errObj.details
            : undefined,
      });
    }

    return payload as T;
  };

  const applyLocale = (qs: URLSearchParams, locale?: string) => {
    const resolved = locale ?? options.defaultLocale;
    if (resolved) {
      qs.set('locale', resolved);
    }
  };

  return {
    collection(slug: string) {
      const encSlug = encodeURIComponent(slug);
      return {
        find(params?: RVCMSFindParams) {
          const qs = new URLSearchParams();
          if (params?.page !== undefined) qs.set('page', String(params.page));
          if (params?.limit !== undefined) qs.set('limit', String(params.limit));
          if (params?.sort) {
            qs.set(
              'sort',
              Array.isArray(params.sort) ? params.sort.join(',') : params.sort,
            );
          }
          if (params?.search) qs.set('search', params.search);
          if (params?.status) qs.set('status', params.status);
          if (params?.where) qs.set('where', JSON.stringify(params.where));
          const pop = serializePopulate(params?.populate);
          if (pop) qs.set('populate', pop);
          if (params?.includeDeleted) qs.set('includeDeleted', 'true');
          if (params?.onlyDeleted) qs.set('onlyDeleted', 'true');
          applyLocale(qs, params?.locale);
          return request(`/collections/${encSlug}`, { method: 'GET' }, qs);
        },

        findById(id: string, opts?: RVCMSReadOptions) {
          const qs = new URLSearchParams();
          const pop = serializePopulate(opts?.populate);
          if (pop) qs.set('populate', pop);
          applyLocale(qs, opts?.locale);
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}`,
            { method: 'GET' },
            qs,
          );
        },

        create(data: Record<string, unknown>, opts?: RVCMSLocaleOptions) {
          const qs = new URLSearchParams();
          applyLocale(qs, opts?.locale);
          return request(
            `/collections/${encSlug}`,
            { method: 'POST', body: JSON.stringify(data) },
            qs,
          );
        },

        update(
          id: string,
          data: Record<string, unknown>,
          opts?: RVCMSLocaleOptions,
        ) {
          const qs = new URLSearchParams();
          applyLocale(qs, opts?.locale);
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}`,
            { method: 'PATCH', body: JSON.stringify(data) },
            qs,
          );
        },

        delete(id: string, opts?: RVCMSDeleteOptions) {
          const qs = new URLSearchParams();
          if (opts?.force) qs.set('force', 'true');
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}`,
            { method: 'DELETE' },
            qs,
          );
        },

        restore(id: string) {
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}/restore`,
            { method: 'POST' },
          );
        },

        duplicate(id: string) {
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}/duplicate`,
            { method: 'POST' },
          );
        },

        revisions(id: string, opts?: RVCMSRevisionsOptions) {
          const qs = new URLSearchParams();
          if (opts?.page !== undefined) qs.set('page', String(opts.page));
          if (opts?.limit !== undefined) qs.set('limit', String(opts.limit));
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}/revisions`,
            { method: 'GET' },
            qs,
          );
        },

        restoreRevision(id: string, revisionId: string) {
          return request(
            `/collections/${encSlug}/${encodeURIComponent(id)}/revisions/${encodeURIComponent(revisionId)}/restore`,
            { method: 'POST' },
          );
        },
      };
    },

    global(slug: string) {
      const encSlug = encodeURIComponent(slug);
      return {
        get(opts?: RVCMSLocaleOptions) {
          const qs = new URLSearchParams();
          applyLocale(qs, opts?.locale);
          return request(`/globals/${encSlug}`, { method: 'GET' }, qs);
        },
        update(data: Record<string, unknown>, opts?: RVCMSLocaleOptions) {
          const qs = new URLSearchParams();
          applyLocale(qs, opts?.locale);
          return request(
            `/globals/${encSlug}`,
            { method: 'PATCH', body: JSON.stringify(data) },
            qs,
          );
        },
      };
    },

    menus: {
      resolve(params?: { location?: 'admin' | 'frontend'; slug?: string }) {
        const qs = new URLSearchParams();
        if (params?.location) qs.set('location', params.location);
        if (params?.slug) qs.set('slug', params.slug);
        return request('/menus/resolve', { method: 'GET' }, qs);
      },
    },

    forms: {
      get(slug: string) {
        return request(`/forms/${encodeURIComponent(slug)}/public`, {
          method: 'GET',
        });
      },
      submit(slug: string, data: Record<string, unknown>) {
        return request(`/forms/${encodeURIComponent(slug)}/submit`, {
          method: 'POST',
          body: JSON.stringify(data),
        });
      },
    },

    redirects: {
      resolve(path: string, opts?: { trackHit?: boolean }) {
        const qs = new URLSearchParams({ path });
        if (opts?.trackHit === false) qs.set('track', 'false');
        return request('/redirects/resolve', { method: 'GET' }, qs);
      },
    },

    health() {
      return request('/health', { method: 'GET' });
    },

    schema() {
      return request('/schema', { method: 'GET' });
    },

    openapi() {
      return request('/openapi.json', { method: 'GET' });
    },
  } as RVCMSClient<TSchema>;
}
