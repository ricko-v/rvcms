import { createHash, randomUUID } from 'node:crypto';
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
import type { MySqlDatabase } from 'drizzle-orm/mysql-core';
import { drizzle } from 'drizzle-orm/mysql2';
import { createPool, type Pool, type PoolOptions } from 'mysql2/promise';
import {
  buildMySqlDrizzleSchema,
  validateTablePrefix,
  type MySqlDrizzleSchema,
  type MySqlTableMeta,
} from './schema-builder.js';
import { buildMySqlSearchSql, buildMySqlWhereSql } from './where-builder.js';

export interface MySqlAdapterOptions {
  uri?: string;
  /** Alias for `uri` for parity with `postgresAdapter`. */
  connectionString?: string;
  pool?: Pool;
  poolConfig?: Omit<PoolOptions, 'uri'>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drizzle?: MySqlDatabase<any, any, any, any>;
  close?: () => Promise<void>;
  tablePrefix?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MySqlExecutor = MySqlDatabase<any, any, any, any>;

function quoteIdent(name: string): string {
  return `\`${name.replaceAll('`', '``')}\``;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    if (result.length > 0 && Array.isArray(result[0])) {
      return result[0] as T[];
    }
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
  }
  return [];
}

function extractAffectedRows(result: unknown): number {
  const target = Array.isArray(result) ? result[0] : result;
  if (target && typeof target === 'object' && 'affectedRows' in target) {
    const n = Number((target as { affectedRows?: unknown }).affectedRows);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const check = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: unknown; errno?: unknown };
    return e.code === 'ER_DUP_ENTRY' || e.errno === 1062;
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

function isIndexableSqlType(sqlType: string): boolean {
  return sqlType !== 'JSON' && sqlType !== 'LONGTEXT';
}

function makeSafeIndexName(tableName: string, colName: string): string {
  const base = `idx_${tableName}_${colName}`;
  if (base.length <= 64) return base;
  const hash = createHash('sha256').update(base).digest('hex').slice(0, 8);
  return `${base.slice(0, 55)}_${hash}`;
}

function assertSafeMySqlUri(uri: string): void {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new RVCMSError(
      'MySQL adapter received an invalid connection URI.',
      'CONFIG_ERROR',
      500,
    );
  }
  if (parsed.protocol !== 'mysql:' && parsed.protocol !== 'mysql2:') {
    throw new RVCMSError(
      `Unsupported MySQL URI protocol "${parsed.protocol}". Expected "mysql:" or "mysql2:".`,
      'CONFIG_ERROR',
      500,
    );
  }
  for (const [rawKey, rawValue] of parsed.searchParams.entries()) {
    const key = rawKey.toLowerCase();
    const val = rawValue.trim().toLowerCase();
    if (
      key === 'multiplestatements' &&
      (val === 'true' || val === '1' || val === 'yes')
    ) {
      throw new RVCMSError(
        'MySQL URI must not enable multipleStatements for security reasons.',
        'CONFIG_ERROR',
        500,
      );
    }
    if (
      (key === 'localinfile' || key === 'allowloadlocalinfile') &&
      (val === 'true' || val === '1' || val === 'yes')
    ) {
      throw new RVCMSError(
        `MySQL URI must not enable "${rawKey}" for security reasons.`,
        'CONFIG_ERROR',
        500,
      );
    }
    if (key === 'flags' && val.includes('local_files')) {
      throw new RVCMSError(
        'MySQL URI must not enable LOCAL_FILES flag for security reasons.',
        'CONFIG_ERROR',
        500,
      );
    }
  }
}

export class MySqlDatabaseAdapter implements DatabaseAdapter {
  public readonly name = 'mysql';
  public readonly dialect = 'mysql' as const;

  private readonly options: MySqlAdapterOptions;
  private readonly tablePrefix: string;
  private readonly ownsPool: boolean;
  private readonly isTx: boolean;

  private pool: Pool | null = null;
  private db: MySqlExecutor | null = null;
  private drizzleSchema: MySqlDrizzleSchema | null = null;

  constructor(
    options: MySqlAdapterOptions,
    internal?: {
      pool: Pool | null;
      db: MySqlExecutor;
      drizzleSchema: MySqlDrizzleSchema;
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

  private ensureDb(): MySqlExecutor {
    if (!this.db) {
      throw new RVCMSError(
        'MySQL adapter is not connected. Call connect() before querying.',
        'DB_NOT_CONNECTED',
        500,
      );
    }
    return this.db;
  }

  private ensureSchema(): MySqlDrizzleSchema {
    if (!this.drizzleSchema) {
      throw new RVCMSError(
        'MySQL adapter is not initialized. Call init(schema) first.',
        'DB_NOT_INITIALIZED',
        500,
      );
    }
    return this.drizzleSchema;
  }

  private getTableMeta(collection: string): MySqlTableMeta {
    const meta = this.ensureSchema().tables[collection];
    if (!meta) {
      throw new RVCMSError(
        `Collection "${collection}" is not registered in MySQL schema.`,
        'COLLECTION_NOT_FOUND',
        404,
      );
    }
    return meta;
  }

  private serializeValues(
    meta: MySqlTableMeta,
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
    meta: MySqlTableMeta,
    row: Record<string, unknown>,
  ): T {
    const doc: Record<string, unknown> = { ...row };
    for (const colMeta of meta.columns.values()) {
      const val = doc[colMeta.name];
      if (colMeta.isDate) {
        if (val instanceof Date) {
          doc[colMeta.name] = val.toISOString();
        } else if (typeof val === 'string' && val.length > 0) {
          const parsed = new Date(val);
          if (!Number.isNaN(parsed.getTime())) {
            doc[colMeta.name] = parsed.toISOString();
          }
        }
      } else if (colMeta.isBoolean && val !== null && val !== undefined) {
        doc[colMeta.name] = Boolean(val);
      } else if (colMeta.isJson && typeof val === 'string') {
        try {
          doc[colMeta.name] = JSON.parse(val);
        } catch {
          // Leave value untouched if driver returned an unparseable string
        }
      }
    }
    return doc as T;
  }

  async init(schema: ResolvedSchema): Promise<void> {
    this.drizzleSchema = buildMySqlDrizzleSchema(schema, this.tablePrefix);
  }

  async connect(): Promise<void> {
    if (this.db) return;
    if (!this.pool) {
      const uri = this.options.uri ?? this.options.connectionString;
      if (!uri) {
        throw new RVCMSError(
          'MySQL adapter requires "uri", "connectionString", "pool", or "drizzle".',
          'CONFIG_ERROR',
          500,
        );
      }
      assertSafeMySqlUri(uri);
      this.pool = createPool({
        uri,
        timezone: 'Z',
        multipleStatements: false,
        ...this.options.poolConfig,
      });
    }
    this.db = drizzle(this.pool) as unknown as MySqlExecutor;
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
    this.drizzleSchema = buildMySqlDrizzleSchema(schema, this.tablePrefix);
    const db = this.ensureDb();
    const { globalsTableName, tables } = this.drizzleSchema;

    await db.execute(
      sql.raw(
        `CREATE TABLE IF NOT EXISTS ${quoteIdent(globalsTableName)} (\`slug\` VARCHAR(191) PRIMARY KEY, \`data\` JSON NOT NULL, \`updatedAt\` DATETIME(3) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      ),
    );

    for (const meta of Object.values(tables)) {
      const colDefs: string[] = [];
      for (const colMeta of meta.columns.values()) {
        if (colMeta.name === 'id') {
          colDefs.push(`${quoteIdent('id')} VARCHAR(191) PRIMARY KEY`);
        } else {
          const nullSql = colMeta.notNull ? ' NOT NULL' : '';
          colDefs.push(
            `${quoteIdent(colMeta.name)} ${colMeta.sqlType}${nullSql}`,
          );
        }
      }

      await db.execute(
        sql.raw(
          `CREATE TABLE IF NOT EXISTS ${quoteIdent(meta.tableName)} (${colDefs.join(', ')}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
        ),
      );

      // Additive column sync for existing tables (works on both MySQL 8 and MariaDB)
      const existingResult = await db.execute(
        sql`SELECT COLUMN_NAME AS column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ${meta.tableName}`,
      );
      const existingCols = new Set(
        extractRows<{ column_name?: string; COLUMN_NAME?: string }>(
          existingResult,
        )
          .map((r) => r.column_name ?? r.COLUMN_NAME)
          .filter((n): n is string => typeof n === 'string' && n.length > 0),
      );

      for (const colMeta of meta.columns.values()) {
        if (!existingCols.has(colMeta.name)) {
          await db.execute(
            sql.raw(
              `ALTER TABLE ${quoteIdent(meta.tableName)} ADD COLUMN ${quoteIdent(colMeta.name)} ${colMeta.sqlType}`,
            ),
          );
        }
      }

      // Inspect existing indexes (MySQL 8 does not support CREATE INDEX IF NOT EXISTS)
      const indexResult = await db.execute(
        sql`SELECT INDEX_NAME AS index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ${meta.tableName}`,
      );
      const existingIndexes = new Set(
        extractRows<{ index_name?: string; INDEX_NAME?: string }>(indexResult)
          .map((r) => r.index_name ?? r.INDEX_NAME)
          .filter((n): n is string => typeof n === 'string' && n.length > 0),
      );

      for (const colMeta of meta.columns.values()) {
        if (colMeta.name === 'id') continue;
        if (!isIndexableSqlType(colMeta.sqlType)) continue;
        if (colMeta.unique || colMeta.indexed) {
          const indexName = makeSafeIndexName(meta.tableName, colMeta.name);
          if (!existingIndexes.has(indexName)) {
            const uniqueSql = colMeta.unique ? 'UNIQUE ' : '';
            await db.execute(
              sql.raw(
                `CREATE ${uniqueSql}INDEX ${quoteIdent(indexName)} ON ${quoteIdent(meta.tableName)} (${quoteIdent(colMeta.name)})`,
              ),
            );
          }
        }
      }
    }
  }

  private combineFilters(
    meta: MySqlTableMeta,
    where?: WhereClause,
    search?: string,
  ): SQL | undefined {
    const parts = [
      buildMySqlWhereSql(meta, where),
      buildMySqlSearchSql(meta, search),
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

    const baseQuery = db.select().from(meta.table).where(filterSql);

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
    const filterSql = buildMySqlWhereSql(meta, where);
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
      await db.insert(meta.table).values(record);
      const created = await this.findById<T>(collection, id);
      return created ?? this.hydrateRow<T>(meta, record);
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
    if (Object.keys(patch).length === 0) {
      return await this.findById<T>(collection, id);
    }

    try {
      await db.update(meta.table).set(patch).where(eq(idCol, id));
      return await this.findById<T>(collection, id);
    } catch (error) {
      handleDbError(error);
    }
  }

  async delete(collection: string, id: string): Promise<boolean> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const idCol = meta.columns.get('id')!.column;
    const result = await db.delete(meta.table).where(eq(idCol, id));
    return extractAffectedRows(result) > 0;
  }

  async count(collection: string, where?: WhereClause): Promise<number> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const filterSql = buildMySqlWhereSql(meta, where);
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
    if (typeof row.data === 'string') {
      try {
        return JSON.parse(row.data) as T;
      } catch {
        return null;
      }
    }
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
      .onDuplicateKeyUpdate({
        set: { data: merged, updatedAt: now },
      });

    return merged as T;
  }

  async transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
    const db = this.ensureDb();
    const drizzleSchema = this.ensureSchema();

    return db.transaction(async (tx) => {
      const scoped = new MySqlDatabaseAdapter(this.options, {
        pool: this.pool,
        db: tx as unknown as MySqlExecutor,
        drizzleSchema,
        isTx: true,
      });
      return fn(scoped);
    });
  }
}

export function mysqlAdapter(
  options: MySqlAdapterOptions,
): MySqlDatabaseAdapter {
  return new MySqlDatabaseAdapter(options);
}
