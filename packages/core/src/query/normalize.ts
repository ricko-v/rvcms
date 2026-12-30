import { ValidationError } from '../errors.js';
import type {
  FindQuery,
  NormalizedFindQuery,
  SortField,
  SortSpec,
  WhereClause,
  WhereFieldCondition,
} from '../types/query.js';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;
const MAX_WHERE_DEPTH = 12;
const FORBIDDEN_PATH_SEGMENTS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function parseSortSpec(spec: SortSpec): SortField {
  if (typeof spec === 'string') {
    const trimmed = spec.trim();
    if (trimmed.startsWith('-')) {
      return { field: trimmed.slice(1), direction: 'desc' };
    }
    return { field: trimmed, direction: 'asc' };
  }
  return {
    field: spec.field,
    direction: spec.direction,
  };
}

export function normalizeSort(
  sort?: SortSpec | SortSpec[],
  defaultSort: SortSpec = '-createdAt',
): SortField[] {
  if (!sort) {
    return [parseSortSpec(defaultSort)];
  }
  const list = Array.isArray(sort) ? sort : [sort];
  const parsed = list
    .map(parseSortSpec)
    .filter((entry) => entry.field.length > 0);
  return parsed.length > 0 ? parsed : [parseSortSpec(defaultSort)];
}

export function mergeWhereClauses(
  ...clauses: Array<WhereClause | undefined>
): WhereClause | undefined {
  const valid = clauses.filter(
    (c): c is WhereClause => c !== undefined && Object.keys(c).length > 0,
  );
  if (valid.length === 0) return undefined;
  if (valid.length === 1) return valid[0];
  return { and: valid };
}

function assertWhereDepth(where?: WhereClause, depth = 0): void {
  if (!where || typeof where !== 'object') return;
  if (depth > MAX_WHERE_DEPTH) {
    throw new ValidationError([
      {
        path: 'where',
        message: 'Query filter nesting exceeds maximum allowed depth.',
      },
    ]);
  }
  if (Array.isArray(where.and)) {
    for (const child of where.and) {
      assertWhereDepth(child, depth + 1);
    }
  }
  if (Array.isArray(where.or)) {
    for (const child of where.or) {
      assertWhereDepth(child, depth + 1);
    }
  }
}

export function normalizeFindQuery(
  query: FindQuery = {},
  defaultSort: SortSpec = '-createdAt',
): NormalizedFindQuery {
  assertWhereDepth(query.where);

  const page =
    typeof query.page === 'number' && Number.isFinite(query.page) && query.page >= 1
      ? Math.floor(query.page)
      : DEFAULT_PAGE;

  const rawLimit =
    typeof query.limit === 'number' && Number.isFinite(query.limit)
      ? Math.floor(query.limit)
      : DEFAULT_LIMIT;
  const limit = Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, rawLimit));

  const statusClause: WhereClause | undefined =
    query.status && query.status !== 'all'
      ? { status: { equals: query.status } }
      : undefined;

  const where = mergeWhereClauses(query.where, statusClause);

  return {
    where,
    sort: normalizeSort(query.sort, defaultSort),
    page,
    limit,
    search: query.search?.trim() ? query.search.trim() : undefined,
    populate: query.populate,
  };
}

function getValueByPath(obj: Record<string, unknown>, path: string): unknown {
  if (!path || FORBIDDEN_PATH_SEGMENTS.has(path)) {
    return undefined;
  }
  if (!path.includes('.')) {
    return Object.prototype.hasOwnProperty.call(obj, path)
      ? obj[path]
      : undefined;
  }
  const segments = path.split('.');
  if (segments.length > 8) {
    return undefined;
  }
  let current: unknown = obj;
  for (const segment of segments) {
    if (
      !segment ||
      FORBIDDEN_PATH_SEGMENTS.has(segment) ||
      current === null ||
      typeof current !== 'object' ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function compareValues(a: unknown, b: unknown): number | null {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() - b.getTime();
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  return null;
}

function matchesCondition(
  actual: unknown,
  condition: WhereFieldCondition,
): boolean {
  for (const [op, expected] of Object.entries(condition)) {
    switch (op) {
      case 'equals':
        if (actual !== expected) return false;
        break;
      case 'not_equals':
        if (actual === expected) return false;
        break;
      case 'contains':
        if (typeof actual === 'string' && typeof expected === 'string') {
          if (!actual.toLowerCase().includes(expected.toLowerCase())) {
            return false;
          }
        } else if (Array.isArray(actual)) {
          if (!actual.includes(expected)) return false;
        } else {
          return false;
        }
        break;
      case 'starts_with':
        if (
          typeof actual !== 'string' ||
          typeof expected !== 'string' ||
          !actual.toLowerCase().startsWith(expected.toLowerCase())
        ) {
          return false;
        }
        break;
      case 'ends_with':
        if (
          typeof actual !== 'string' ||
          typeof expected !== 'string' ||
          !actual.toLowerCase().endsWith(expected.toLowerCase())
        ) {
          return false;
        }
        break;
      case 'in':
        if (!Array.isArray(expected) || !expected.includes(actual)) {
          return false;
        }
        break;
      case 'not_in':
        if (Array.isArray(expected) && expected.includes(actual)) {
          return false;
        }
        break;
      case 'gt': {
        const cmp = compareValues(actual, expected);
        if (cmp === null || cmp <= 0) return false;
        break;
      }
      case 'gte': {
        const cmp = compareValues(actual, expected);
        if (cmp === null || cmp < 0) return false;
        break;
      }
      case 'lt': {
        const cmp = compareValues(actual, expected);
        if (cmp === null || cmp >= 0) return false;
        break;
      }
      case 'lte': {
        const cmp = compareValues(actual, expected);
        if (cmp === null || cmp > 0) return false;
        break;
      }
      case 'exists': {
        const exists = actual !== undefined && actual !== null;
        if (exists !== Boolean(expected)) return false;
        break;
      }
      default:
        return false;
    }
  }
  return true;
}

export function matchesWhere(
  doc: Record<string, unknown>,
  where?: WhereClause,
  depth = 0,
): boolean {
  if (!where) return true;
  if (depth > MAX_WHERE_DEPTH) return false;

  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;

    if (key === 'and') {
      if (!Array.isArray(value)) return false;
      if (!value.every((clause) => matchesWhere(doc, clause, depth + 1))) {
        return false;
      }
    } else if (key === 'or') {
      if (!Array.isArray(value)) return false;
      if (!value.some((clause) => matchesWhere(doc, clause, depth + 1))) {
        return false;
      }
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const actual = getValueByPath(doc, key);
      if (!matchesCondition(actual, value as WhereFieldCondition)) {
        return false;
      }
    }
  }

  return true;
}
