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
import type { MySqlColumnMeta, MySqlTableMeta } from './schema-builder.js';

const JSON_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;
const FORBIDDEN_JSON_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_WHERE_DEPTH = 12;

function escapeLikePattern(value: string): string {
  return value.replace(/[|%_]/g, '|$&');
}

function coerceOperand(
  colMeta: MySqlColumnMeta,
  value: unknown,
  isJsonPath: boolean,
): unknown {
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
  meta: MySqlTableMeta,
  key: string,
): {
  columnMeta: MySqlColumnMeta;
  expr: SQL;
  rawExtract: SQL | null;
  isJsonPath: boolean;
} {
  if (!key.includes('.')) {
    const colMeta = meta.columns.get(key);
    if (!colMeta) {
      throw new RVCMSError(
        `Unknown query field "${key}" in collection "${meta.slug}".`,
        'INVALID_QUERY',
        400,
      );
    }
    return {
      columnMeta: colMeta,
      expr: sql`${colMeta.column}`,
      rawExtract: null,
      isJsonPath: false,
    };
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
    if (!JSON_SEGMENT_REGEX.test(seg) || FORBIDDEN_JSON_SEGMENTS.has(seg)) {
      throw new RVCMSError(
        `Invalid JSON path segment "${seg}" in query field "${key}".`,
        'INVALID_QUERY',
        400,
      );
    }
  }
  const mysqlPath = `$.${pathSegments.map((s) => `"${s}"`).join('.')}`;
  const rawExtract = sql`JSON_EXTRACT(${colMeta.column}, ${mysqlPath})`;
  return {
    columnMeta: colMeta,
    expr: sql`JSON_UNQUOTE(${rawExtract})`,
    rawExtract,
    isJsonPath: true,
  };
}

function buildConditionSql(
  meta: MySqlTableMeta,
  key: string,
  condition: WhereFieldCondition,
): SQL | undefined {
  const { columnMeta, expr, rawExtract, isJsonPath } = resolveFieldTarget(
    meta,
    key,
  );
  const parts: SQL[] = [];

  for (const [op, rawExpected] of Object.entries(condition)) {
    const expected = coerceOperand(columnMeta, rawExpected, isJsonPath);

    switch (op) {
      case 'equals':
        if (rawExpected === null) {
          if (isJsonPath && rawExtract) {
            parts.push(
              sql`(${rawExtract} IS NULL OR JSON_TYPE(${rawExtract}) = 'NULL')`,
            );
          } else {
            parts.push(isNull(expr));
          }
        } else {
          parts.push(eq(expr, expected as never));
        }
        break;
      case 'not_equals':
        if (rawExpected === null) {
          if (isJsonPath && rawExtract) {
            parts.push(
              sql`(${rawExtract} IS NOT NULL AND JSON_TYPE(${rawExtract}) != 'NULL')`,
            );
          } else {
            parts.push(isNotNull(expr));
          }
        } else if (isJsonPath && rawExtract) {
          parts.push(
            sql`(${rawExtract} IS NULL OR JSON_TYPE(${rawExtract}) = 'NULL' OR ${expr} != ${expected})`,
          );
        } else {
          const cond = or(isNull(expr), ne(expr, expected as never));
          if (cond) parts.push(cond);
        }
        break;
      case 'contains':
        if (!isJsonPath && columnMeta.isJson) {
          const jsonNeedle = JSON.stringify(rawExpected);
          parts.push(sql`JSON_CONTAINS(${columnMeta.column}, ${jsonNeedle})`);
        } else if (typeof rawExpected === 'string') {
          const pattern = `%${escapeLikePattern(rawExpected)}%`;
          parts.push(
            sql`LOWER(CAST(${expr} AS CHAR)) LIKE LOWER(${pattern}) ESCAPE '|'`,
          );
        } else {
          parts.push(sql`1 = 0`);
        }
        break;
      case 'starts_with':
        if (typeof rawExpected === 'string') {
          const pattern = `${escapeLikePattern(rawExpected)}%`;
          parts.push(
            sql`LOWER(CAST(${expr} AS CHAR)) LIKE LOWER(${pattern}) ESCAPE '|'`,
          );
        } else {
          parts.push(sql`1 = 0`);
        }
        break;
      case 'ends_with':
        if (typeof rawExpected === 'string') {
          const pattern = `%${escapeLikePattern(rawExpected)}`;
          parts.push(
            sql`LOWER(CAST(${expr} AS CHAR)) LIKE LOWER(${pattern}) ESCAPE '|'`,
          );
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
          const nullCond =
            isJsonPath && rawExtract
              ? sql`(${rawExtract} IS NULL OR JSON_TYPE(${rawExtract}) = 'NULL')`
              : isNull(expr);
          const cond = or(nullCond, notInArray(expr, list as never[]));
          if (cond) parts.push(cond);
        }
        break;
      case 'gt':
        if (isJsonPath && rawExtract && typeof rawExpected === 'number') {
          parts.push(sql`CAST(${rawExtract} AS DOUBLE) > ${rawExpected}`);
        } else {
          parts.push(gt(expr, expected as never));
        }
        break;
      case 'gte':
        if (isJsonPath && rawExtract && typeof rawExpected === 'number') {
          parts.push(sql`CAST(${rawExtract} AS DOUBLE) >= ${rawExpected}`);
        } else {
          parts.push(gte(expr, expected as never));
        }
        break;
      case 'lt':
        if (isJsonPath && rawExtract && typeof rawExpected === 'number') {
          parts.push(sql`CAST(${rawExtract} AS DOUBLE) < ${rawExpected}`);
        } else {
          parts.push(lt(expr, expected as never));
        }
        break;
      case 'lte':
        if (isJsonPath && rawExtract && typeof rawExpected === 'number') {
          parts.push(sql`CAST(${rawExtract} AS DOUBLE) <= ${rawExpected}`);
        } else {
          parts.push(lte(expr, expected as never));
        }
        break;
      case 'exists':
        if (isJsonPath && rawExtract) {
          parts.push(
            rawExpected
              ? sql`(${rawExtract} IS NOT NULL AND JSON_TYPE(${rawExtract}) != 'NULL')`
              : sql`(${rawExtract} IS NULL OR JSON_TYPE(${rawExtract}) = 'NULL')`,
          );
        } else {
          parts.push(rawExpected ? isNotNull(expr) : isNull(expr));
        }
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

export function buildMySqlWhereSql(
  meta: MySqlTableMeta,
  where?: WhereClause,
  depth = 0,
): SQL | undefined {
  if (!where) return undefined;
  if (depth > MAX_WHERE_DEPTH) {
    throw new RVCMSError(
      `Where clause exceeds maximum nesting depth (${MAX_WHERE_DEPTH}).`,
      'INVALID_QUERY',
      400,
    );
  }

  const clauses: SQL[] = [];

  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;

    if (key === 'and') {
      if (Array.isArray(value)) {
        const sub = value
          .map((item) => buildMySqlWhereSql(meta, item, depth + 1))
          .filter((s): s is SQL => s !== undefined);
        const combined = sub.length > 0 ? and(...sub) : undefined;
        if (combined) clauses.push(combined);
      }
    } else if (key === 'or') {
      if (Array.isArray(value)) {
        const sub = value
          .map((item) => buildMySqlWhereSql(meta, item, depth + 1))
          .filter((s): s is SQL => s !== undefined);
        const combined = sub.length > 0 ? or(...sub) : undefined;
        if (combined) clauses.push(combined);
      }
    } else if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      const cond = buildConditionSql(meta, key, value as WhereFieldCondition);
      if (cond) clauses.push(cond);
    }
  }

  return clauses.length > 0 ? and(...clauses) : undefined;
}

export function buildMySqlSearchSql(
  meta: MySqlTableMeta,
  search?: string,
): SQL | undefined {
  const trimmed = search?.trim();
  if (!trimmed || meta.searchableColumns.length === 0) return undefined;
  const pattern = `%${escapeLikePattern(trimmed)}%`;
  const parts = meta.searchableColumns.map(
    (col) => sql`LOWER(CAST(${col} AS CHAR)) LIKE LOWER(${pattern}) ESCAPE '|'`,
  );
  return or(...parts);
}
