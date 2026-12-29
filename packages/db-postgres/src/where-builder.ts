import {
  RVCMSError,
  type WhereClause,
  type WhereFieldCondition,
} from '@rvcms/core';
import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { PostgresColumnMeta, PostgresTableMeta } from './schema-builder.js';

const JSON_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function coerceOperand(colMeta: PostgresColumnMeta, value: unknown, isJsonPath: boolean): unknown {
  if (isJsonPath) {
    return value === null || value === undefined ? value : String(value);
  }
  if (colMeta.isDate && typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return value;
}

function resolveFieldTarget(
  meta: PostgresTableMeta,
  key: string,
): { columnMeta: PostgresColumnMeta; expr: SQL; isJsonPath: boolean } {
  if (!key.includes('.')) {
    const colMeta = meta.columns.get(key);
    if (!colMeta) {
      throw new RVCMSError(
        `Unknown query field "${key}" in collection "${meta.slug}".`,
        'INVALID_QUERY',
        400,
      );
    }
    return { columnMeta: colMeta, expr: sql`${colMeta.column}`, isJsonPath: false };
  }

  const segments = key.split('.');
  const baseField = segments[0]!;
  const pathSegments = segments.slice(1);
  const colMeta = meta.columns.get(baseField);
  if (!colMeta || !colMeta.isJson) {
    throw new RVCMSError(
      `Invalid JSON path "${key}" in collection "${meta.slug}".`,
      'INVALID_QUERY',
      400,
    );
  }
  for (const seg of pathSegments) {
    if (!JSON_SEGMENT_REGEX.test(seg)) {
      throw new RVCMSError(
        `Invalid JSON path segment "${seg}" in query field "${key}".`,
        'INVALID_QUERY',
        400,
      );
    }
  }
  const pgPath = `{${pathSegments.join(',')}}`;
  return {
    columnMeta: colMeta,
    expr: sql`(${colMeta.column} #>> ${pgPath}::text[])`,
    isJsonPath: true,
  };
}

function buildConditionSql(
  meta: PostgresTableMeta,
  key: string,
  condition: WhereFieldCondition,
): SQL | undefined {
  const { columnMeta, expr, isJsonPath } = resolveFieldTarget(meta, key);
  const parts: SQL[] = [];

  for (const [op, rawExpected] of Object.entries(condition)) {
    const expected = coerceOperand(columnMeta, rawExpected, isJsonPath);

    switch (op) {
      case 'equals':
        if (rawExpected === null) {
          parts.push(isNull(expr));
        } else {
          parts.push(eq(expr, expected as never));
        }
        break;
      case 'not_equals':
        if (rawExpected === null) {
          parts.push(isNotNull(expr));
        } else {
          const cond = or(isNull(expr), ne(expr, expected as never));
          if (cond) parts.push(cond);
        }
        break;
      case 'contains':
        if (!isJsonPath && columnMeta.isJson) {
          const jsonNeedle = JSON.stringify([rawExpected]);
          parts.push(sql`${columnMeta.column} @> ${jsonNeedle}::jsonb`);
        } else if (typeof rawExpected === 'string') {
          const pattern = `%${escapeLikePattern(rawExpected)}%`;
          parts.push(sql`${expr} ILIKE ${pattern} ESCAPE '\\'`);
        } else {
          parts.push(sql`1 = 0`);
        }
        break;
      case 'starts_with':
        if (typeof rawExpected === 'string') {
          const pattern = `${escapeLikePattern(rawExpected)}%`;
          parts.push(sql`${expr} ILIKE ${pattern} ESCAPE '\\'`);
        } else {
          parts.push(sql`1 = 0`);
        }
        break;
      case 'ends_with':
        if (typeof rawExpected === 'string') {
          const pattern = `%${escapeLikePattern(rawExpected)}`;
          parts.push(sql`${expr} ILIKE ${pattern} ESCAPE '\\'`);
        } else {
          parts.push(sql`1 = 0`);
        }
        break;
      case 'in':
        if (!Array.isArray(rawExpected) || rawExpected.length === 0) {
          parts.push(sql`1 = 0`);
        } else {
          const list = rawExpected.map((v) =>
            coerceOperand(columnMeta, v, isJsonPath),
          );
          parts.push(inArray(expr, list as never[]));
        }
        break;
      case 'not_in':
        if (!Array.isArray(rawExpected) || rawExpected.length === 0) {
          parts.push(sql`1 = 1`);
        } else {
          const list = rawExpected.map((v) =>
            coerceOperand(columnMeta, v, isJsonPath),
          );
          const cond = or(isNull(expr), notInArray(expr, list as never[]));
          if (cond) parts.push(cond);
        }
        break;
      case 'gt':
        if (isJsonPath && typeof rawExpected === 'number') {
          parts.push(sql`(${expr})::double precision > ${rawExpected}`);
        } else {
          parts.push(gt(expr, expected as never));
        }
        break;
      case 'gte':
        if (isJsonPath && typeof rawExpected === 'number') {
          parts.push(sql`(${expr})::double precision >= ${rawExpected}`);
        } else {
          parts.push(gte(expr, expected as never));
        }
        break;
      case 'lt':
        if (isJsonPath && typeof rawExpected === 'number') {
          parts.push(sql`(${expr})::double precision < ${rawExpected}`);
        } else {
          parts.push(lt(expr, expected as never));
        }
        break;
      case 'lte':
        if (isJsonPath && typeof rawExpected === 'number') {
          parts.push(sql`(${expr})::double precision <= ${rawExpected}`);
        } else {
          parts.push(lte(expr, expected as never));
        }
        break;
      case 'exists':
        parts.push(rawExpected ? isNotNull(expr) : isNull(expr));
        break;
      default:
        throw new RVCMSError(
          `Unsupported where operator "${op}".`,
          'INVALID_QUERY',
          400,
        );
    }
  }

  return parts.length > 0 ? and(...parts) : undefined;
}

export function buildPostgresWhereSql(
  meta: PostgresTableMeta,
  where?: WhereClause,
): SQL | undefined {
  if (!where) return undefined;

  const clauses: SQL[] = [];

  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;

    if (key === 'and') {
      if (Array.isArray(value)) {
        const sub = value
          .map((item) => buildPostgresWhereSql(meta, item))
          .filter((s): s is SQL => s !== undefined);
        const combined = sub.length > 0 ? and(...sub) : undefined;
        if (combined) clauses.push(combined);
      }
    } else if (key === 'or') {
      if (Array.isArray(value)) {
        const sub = value
          .map((item) => buildPostgresWhereSql(meta, item))
          .filter((s): s is SQL => s !== undefined);
        const combined = sub.length > 0 ? or(...sub) : undefined;
        if (combined) clauses.push(combined);
      }
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const cond = buildConditionSql(meta, key, value as WhereFieldCondition);
      if (cond) clauses.push(cond);
    }
  }

  return clauses.length > 0 ? and(...clauses) : undefined;
}

export function buildPostgresSearchSql(
  meta: PostgresTableMeta,
  search?: string,
): SQL | undefined {
  const trimmed = search?.trim();
  if (!trimmed || meta.searchableColumns.length === 0) return undefined;
  const pattern = `%${escapeLikePattern(trimmed)}%`;
  const parts = meta.searchableColumns.map(
    (col) => sql`CAST(${col} AS TEXT) ILIKE ${pattern} ESCAPE '\\'`,
  );
  return or(...parts);
}
