import { randomUUID } from 'node:crypto';
import {
  ConflictError,
  RVCMSError,
  type BaseDocument,
  type DatabaseAdapter,
  type NormalizedFindQuery,
  type PaginatedResult,
  type ResolvedSchema,
  type WhereClause,
} from '@rvcms/core';
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { Pool, type PoolConfig } from 'pg';
import {
  buildPostgresDrizzleSchema,
  validateTablePrefix,
  type PostgresDrizzleSchema,
  type PostgresTableMeta,
} from './schema-builder.js';
import {
  buildPostgresSearchSql,
  buildPostgresWhereSql,
} from './where-builder.js';

export interface PostgresAdapterOptions {
  connectionString?: string;
  pool?: Pool;
  poolConfig?: Omit<PoolConfig, 'connectionString'>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drizzle?: PgDatabase<any, any, any>;
  close?: () => Promise<void>;
  tablePrefix?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PostgresExecutor = PgDatabase<any, any, any>;

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === 'object' && 'rows' in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
  }
  return [];
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const check = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: unknown; message?: unknown };
    return e.code === '23505';
  };
  return check(error) || check((error as { cause?: unknown }).cause);
}

function handleDbError(error: unknown): never {
  if (isUniqueConstraintError(error)) {
    throw new ConflictError('A record with this unique value already exists.');
  }
  throw error;
}

function toDate(value: unknown, fallback: Date): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}

export class PostgresDatabaseAdapter implements DatabaseAdapter {
  public readonly name = 'postgres';
  public readonly dialect = 'postgres' as const;

  private readonly options: PostgresAdapterOptions;
  private readonly tablePrefix: string;
  private readonly ownsPool: boolean;
  private readonly isTx: boolean;

  private pool: Pool | null = null;
  private db: PostgresExecutor | null = null;
  private drizzleSchema: PostgresDrizzleSchema | null = null;

  constructor(
    options: PostgresAdapterOptions,
    internal?: {
      pool: Pool | null;
      db: PostgresExecutor;
      drizzleSchema: PostgresDrizzleSchema;
      isTx: boolean;
    },
  ) {
    this.options = options;
    this.tablePrefix = validateTablePrefix(options.tablePrefix ?? 'rv_');
    this.ownsPool = !options.pool && !options.drizzle;

    if (internal) {
      this.pool = internal.pool;
      this.db = internal.db;
      this.drizzleSchema = internal.drizzleSchema;
      this.isTx = internal.isTx;
    } else {
      this.isTx = false;
      if (options.pool) {
        this.pool = options.pool;
      }
      if (options.drizzle) {
        this.db = options.drizzle;
      }
    }
  }

  private ensureDb(): PostgresExecutor {
    if (!this.db) {
      throw new RVCMSError(
        'PostgreSQL adapter is not connected. Call connect() before querying.',
        'DB_NOT_CONNECTED',
        500,
      );
    }
    return this.db;
  }

  private ensureSchema(): PostgresDrizzleSchema {
    if (!this.drizzleSchema) {
      throw new RVCMSError(
        'PostgreSQL adapter is not initialized. Call init(schema) first.',
        'DB_NOT_INITIALIZED',
        500,
      );
    }
    return this.drizzleSchema;
  }

  private getTableMeta(collection: string): PostgresTableMeta {
    const meta = this.ensureSchema().tables[collection];
    if (!meta) {
      throw new RVCMSError(
        `Collection "${collection}" is not registered in PostgreSQL schema.`,
        'COLLECTION_NOT_FOUND',
        404,
      );
    }
    return meta;
  }

  private serializeValues(
    meta: PostgresTableMeta,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(data)) {
      const colMeta = meta.columns.get(key);
      if (!colMeta || val === undefined) continue;
      if (colMeta.isDate && val !== null) {
        values[key] = toDate(val, new Date());
      } else {
        values[key] = val;
      }
    }
    return values;
  }

  private hydrateRow<T>(
    meta: PostgresTableMeta,
    row: Record<string, unknown>,
  ): T {
    const doc: Record<string, unknown> = { ...row };
    for (const colMeta of meta.columns.values()) {
      const val = doc[colMeta.name];
      if (colMeta.isDate && val instanceof Date) {
        doc[colMeta.name] = val.toISOString();
      }
    }
    return doc as T;
  }

  async init(schema: ResolvedSchema): Promise<void> {
    this.drizzleSchema = buildPostgresDrizzleSchema(schema, this.tablePrefix);
  }

  async connect(): Promise<void> {
    if (this.db) return;
    if (!this.pool) {
      if (!this.options.connectionString) {
        throw new RVCMSError(
          'PostgreSQL adapter requires "connectionString", "pool", or "drizzle".',
          'CONFIG_ERROR',
          500,
        );
      }
      this.pool = new Pool({
        connectionString: this.options.connectionString,
        ...this.options.poolConfig,
      });
    }
    this.db = drizzle(this.pool);
  }

  async disconnect(): Promise<void> {
    if (this.isTx) return;
    if (this.options.close) {
      await this.options.close();
      this.db = null;
      return;
    }
    if (this.pool && this.ownsPool) {
      await this.pool.end();
      this.pool = null;
    }
    if (!this.options.drizzle) {
      this.db = null;
    }
  }

  async syncSchema(schema: ResolvedSchema): Promise<void> {
    this.drizzleSchema = buildPostgresDrizzleSchema(schema, this.tablePrefix);
    const db = this.ensureDb();
    const { globalsTableName, tables } = this.drizzleSchema;

    await db.execute(
      sql.raw(
        `CREATE TABLE IF NOT EXISTS ${quoteIdent(globalsTableName)} ("slug" TEXT PRIMARY KEY, "data" JSONB NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL)`,
      ),
    );

    for (const meta of Object.values(tables)) {
      const colDefs: string[] = [];
      for (const colMeta of meta.columns.values()) {
        if (colMeta.name === 'id') {
          colDefs.push(`${quoteIdent('id')} TEXT PRIMARY KEY`);
        } else {
          const nullSql = colMeta.notNull ? ' NOT NULL' : '';
          colDefs.push(
            `${quoteIdent(colMeta.name)} ${colMeta.sqlType}${nullSql}`,
          );
        }
      }

      await db.execute(
        sql.raw(
          `CREATE TABLE IF NOT EXISTS ${quoteIdent(meta.tableName)} (${colDefs.join(', ')})`,
        ),
      );

      // Additive column sync for existing tables
      const existingResult = await db.execute(
        sql`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ${meta.tableName}`,
      );
      const existingCols = new Set(
        extractRows<{ column_name: string }>(existingResult).map(
          (r) => r.column_name,
        ),
      );

      for (const colMeta of meta.columns.values()) {
        if (!existingCols.has(colMeta.name)) {
          await db.execute(
            sql.raw(
              `ALTER TABLE ${quoteIdent(meta.tableName)} ADD COLUMN IF NOT EXISTS ${quoteIdent(colMeta.name)} ${colMeta.sqlType}`,
            ),
          );
        }
      }

      // Indexes & unique constraints
      for (const colMeta of meta.columns.values()) {
        if (colMeta.name === 'id') continue;
        if (colMeta.unique || colMeta.indexed) {
          const indexName = `idx_${meta.tableName}_${colMeta.name}`;
          const uniqueSql = colMeta.unique ? 'UNIQUE ' : '';
          await db.execute(
            sql.raw(
              `CREATE ${uniqueSql}INDEX IF NOT EXISTS ${quoteIdent(indexName)} ON ${quoteIdent(meta.tableName)} (${quoteIdent(colMeta.name)})`,
            ),
          );
        }
      }
    }
  }

  private combineFilters(
    meta: PostgresTableMeta,
    where?: WhereClause,
    search?: string,
  ): SQL | undefined {
    const parts = [
      buildPostgresWhereSql(meta, where),
      buildPostgresSearchSql(meta, search),
    ].filter((s): s is SQL => s !== undefined);
    return parts.length > 0 ? and(...parts) : undefined;
  }

  async find<T extends BaseDocument = BaseDocument>(
    collection: string,
    query: NormalizedFindQuery,
  ): Promise<PaginatedResult<T>> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const filterSql = this.combineFilters(meta, query.where, query.search);

    const orderBy = query.sort.map((s) => {
      const colMeta = meta.columns.get(s.field);
      if (!colMeta) {
        throw new RVCMSError(
          `Unknown sort field "${s.field}" in collection "${collection}".`,
          'INVALID_QUERY',
          400,
        );
      }
      return s.direction === 'desc'
        ? desc(colMeta.column)
        : asc(colMeta.column);
    });

    const countRows = await db
      .select({ count: sql<string>`count(*)` })
      .from(meta.table)
      .where(filterSql);
    const totalDocs = Number(countRows[0]?.count ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalDocs / query.limit));
    const offset = (query.page - 1) * query.limit;

    const baseQuery = db
      .select()
      .from(meta.table)
      .where(filterSql);

    const rows =
      orderBy.length > 0
        ? await baseQuery.orderBy(...orderBy).limit(query.limit).offset(offset)
        : await baseQuery.limit(query.limit).offset(offset);

    return {
      docs: rows.map((row) =>
        this.hydrateRow<T>(meta, row as Record<string, unknown>),
      ),
      totalDocs,
      limit: query.limit,
      page: query.page,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPrevPage: query.page > 1,
    };
  }

  async findById<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
  ): Promise<T | null> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const idCol = meta.columns.get('id')!.column;
    const rows = await db
      .select()
      .from(meta.table)
      .where(eq(idCol, id))
      .limit(1);
    const row = rows[0];
    return row
      ? this.hydrateRow<T>(meta, row as Record<string, unknown>)
      : null;
  }

  async findOne<T extends BaseDocument = BaseDocument>(
    collection: string,
    where: WhereClause,
  ): Promise<T | null> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const filterSql = buildPostgresWhereSql(meta, where);
    const rows = await db
      .select()
      .from(meta.table)
      .where(filterSql)
      .limit(1);
    const row = rows[0];
    return row
      ? this.hydrateRow<T>(meta, row as Record<string, unknown>)
      : null;
  }

  async create<T extends BaseDocument = BaseDocument>(
    collection: string,
    data: Record<string, unknown>,
  ): Promise<T> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const now = new Date();
    const id =
      typeof data.id === 'string' && data.id.length > 0
        ? data.id
        : randomUUID();

    const record: Record<string, unknown> = {
      ...this.serializeValues(meta, data),
      id,
    };
    if (meta.hasTimestamps) {
      record.createdAt = toDate(data.createdAt, now);
      record.updatedAt = toDate(data.updatedAt, now);
    }

    try {
      const rows = await db.insert(meta.table).values(record).returning();
      const row = rows[0];
      return this.hydrateRow<T>(meta, row as Record<string, unknown>);
    } catch (error) {
      handleDbError(error);
    }
  }

  async update<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
    data: Record<string, unknown>,
  ): Promise<T | null> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const idCol = meta.columns.get('id')!.column;

    const patch = this.serializeValues(meta, data);
    delete patch.id;
    delete patch.createdAt;
    if (meta.hasTimestamps) {
      patch.updatedAt = toDate(data.updatedAt, new Date());
    }

    try {
      const rows = await db
        .update(meta.table)
        .set(patch)
        .where(eq(idCol, id))
        .returning();
      const row = rows[0];
      return row
        ? this.hydrateRow<T>(meta, row as Record<string, unknown>)
        : null;
    } catch (error) {
      handleDbError(error);
    }
  }

  async delete(collection: string, id: string): Promise<boolean> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const idCol = meta.columns.get('id')!.column;
    const rows = await db
      .delete(meta.table)
      .where(eq(idCol, id))
      .returning({ id: idCol });
    return rows.length > 0;
  }

  async count(collection: string, where?: WhereClause): Promise<number> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const filterSql = buildPostgresWhereSql(meta, where);
    const rows = await db
      .select({ count: sql<string>`count(*)` })
      .from(meta.table)
      .where(filterSql);
    return Number(rows[0]?.count ?? 0);
  }

  async getGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
  ): Promise<T | null> {
    const db = this.ensureDb();
    const { globalsTable } = this.ensureSchema();
    const rows = await db
      .select()
      .from(globalsTable)
      .where(eq(globalsTable.slug, slug))
      .limit(1);
    const row = rows[0] as { data?: unknown } | undefined;
    if (!row) return null;
    return row.data as T;
  }

  async updateGlobal<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(slug: string, data: Record<string, unknown>): Promise<T> {
    const db = this.ensureDb();
    const { globalsTable } = this.ensureSchema();
    const existing = (await this.getGlobal(slug)) ?? {};
    const now = new Date();
    const merged: Record<string, unknown> = {
      ...existing,
      ...data,
      updatedAt: now.toISOString(),
    };

    await db
      .insert(globalsTable)
      .values({ slug, data: merged, updatedAt: now })
      .onConflictDoUpdate({
        target: globalsTable.slug,
        set: { data: merged, updatedAt: now },
      });

    return merged as T;
  }

  async transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
    const db = this.ensureDb();
    const drizzleSchema = this.ensureSchema();

    return db.transaction(async (tx) => {
      const scoped = new PostgresDatabaseAdapter(this.options, {
        pool: this.pool,
        db: tx as unknown as PostgresExecutor,
        drizzleSchema,
        isTx: true,
      });
      return fn(scoped);
    });
  }
}

export function postgresAdapter(
  options: PostgresAdapterOptions,
): PostgresDatabaseAdapter {
  return new PostgresDatabaseAdapter(options);
}
