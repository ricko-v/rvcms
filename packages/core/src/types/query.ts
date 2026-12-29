export type DocumentStatus = 'draft' | 'published';

export type WhereOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'starts_with'
  | 'ends_with'
  | 'in'
  | 'not_in'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'exists';

export type WhereFieldCondition = Partial<Record<WhereOperator, unknown>>;

export interface WhereClause {
  and?: WhereClause[];
  or?: WhereClause[];
  [field: string]: WhereFieldCondition | WhereClause[] | undefined;
}

export type SortDirection = 'asc' | 'desc';

export interface SortField {
  field: string;
  direction: SortDirection;
}

export type SortSpec = string | SortField;

export interface FindQuery {
  where?: WhereClause;
  sort?: SortSpec | SortSpec[];
  page?: number;
  limit?: number;
  search?: string;
  populate?: string[] | boolean;
  status?: DocumentStatus | 'all';
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  locale?: string;
}

export interface NormalizedFindQuery {
  where?: WhereClause;
  sort: SortField[];
  page: number;
  limit: number;
  search?: string;
  populate?: string[] | boolean;
}

export interface PaginatedResult<T> {
  docs: T[];
  totalDocs: number;
  limit: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}
