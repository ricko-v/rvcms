import { randomUUID } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';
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
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  buildSqliteDrizzleSchema,
  validateTablePrefix,
  type SqliteDrizzleSchema,
  type SqliteTableMeta,
} from './schema-builder.js';
import { buildSqliteSearchSql, buildSqliteWhereSql } from './where-builder.js';

export interface SqliteAdapterOptions {
  url: string;
  authToken?: string;
  tablePrefix?: string;
  client?: Client;
}

type SqliteExecutor = Pick<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  LibSQLDatabase<any>,
  'select' | 'insert' | 'update' | 'delete' | 'run' | 'all' | 'transaction'
>;

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const check = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: unknown; message?: unknown };
    if (
      typeof e.code === 'string' &&
      (e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY')
    ) {
      return true;
    }
    if (
      typeof e.message === 'string' &&
      e.message.includes('UNIQUE constraint failed')
    ) {
      return true;
    }
    return false;
  };
  return (
    check(error) ||
    check((error as { cause?: unknown }).cause)
  );
}

function handleDbError(error: unknown): never {
  if (isUniqueConstraintError(error)) {
    throw new ConflictError('A record with this unique value already exists.');
  }
  throw error;
}

export class SqliteDatabaseAdapter implements DatabaseAdapter {
  public readonly name = 'sqlite';
  public readonly dialect = 'sqlite' as const;

  private readonly options: SqliteAdapterOptions;
  private readonly tablePrefix: string;
  private readonly ownsClient: boolean;

  private client: Client | null = null;
  private db: SqliteExecutor | null = null;
  private drizzleSchema: SqliteDrizzleSchema | null = null;
  private readonly isTx: boolean;

  constructor(
    options: SqliteAdapterOptions,
    internal?: {
      client: Client;
      db: SqliteExecutor;
      drizzleSchema: SqliteDrizzleSchema;
      isTx: boolean;
    },
  ) {
    this.options = options;
    this.tablePrefix = validateTablePrefix(options.tablePrefix ?? 'rv_');
    this.ownsClient = !options.client;
    if (internal) {
      this.client = internal.client;
      this.db = internal.db;
      this.drizzleSchema = internal.drizzleSchema;
      this.isTx = internal.isTx;
    } else {
      this.isTx = false;
      if (options.client) {
        this.client = options.client;
      }
    }
  }

  private ensureDb(): SqliteExecutor {
    if (!this.db) {
      throw new RVCMSError(
        'SQLite adapter is not connected. Call connect() before querying.',
        'DB_NOT_CONNECTED',
        500,
      );
    }
    return this.db;
  }

  private ensureSchema(): SqliteDrizzleSchema {
    if (!this.drizzleSchema) {
      throw new RVCMSError(
        'SQLite adapter is not initialized. Call init(schema) first.',
        'DB_NOT_INITIALIZED',
        500,
      );
    }
    return this.drizzleSchema;
  }

  private getTableMeta(collection: string): SqliteTableMeta {
    const meta = this.ensureSchema().tables[collection];
    if (!meta) {
      throw new RVCMSError(
        `Collection "${collection}" is not registered in SQLite schema.`,
        'COLLECTION_NOT_FOUND',
        404,
      );
    }
    return meta;
  }

  private pickValues(
    meta: SqliteTableMeta,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(data)) {
      const colMeta = meta.columns.get(key);
      if (!colMeta || val === undefined) continue;
      if (colMeta.isJson && val !== null) {
        values[key] = JSON.stringify(val);
      } else {
        values[key] = val;
      }
    }
    return values;
  }

  private hydrateRow<T>(meta: SqliteTableMeta, row: Record<string, unknown>): T {
    const doc: Record<string, unknown> = { ...row };
    for (const colMeta of meta.columns.values()) {
      const value = doc[colMeta.name];
      if (colMeta.isBoolean && typeof value === 'number') {
        doc[colMeta.name] = value === 1;
      } else if (colMeta.isJson && typeof value === 'string') {
        try {
          doc[colMeta.name] = JSON.parse(value);
        } catch {
          // Leave as string if not valid JSON
        }
      }
    }
    return doc as T;
  }

  async init(schema: ResolvedSchema): Promise<void> {
    this.drizzleSchema = buildSqliteDrizzleSchema(schema, this.tablePrefix);
  }

  async connect(): Promise<void> {
    if (this.db) return;
    if (!this.client) {
      this.client = createClient({
        url: this.options.url,
        authToken: this.options.authToken,
      });
    }
    this.db = drizzle(this.client);
  }

  async disconnect(): Promise<void> {
    if (this.isTx) return;
    if (this.client && this.ownsClient) {
      this.client.close();
      this.client = null;
    }
    this.db = null;
  }

  async syncSchema(schema: ResolvedSchema): Promise<void> {
    if (!this.drizzleSchema) {
      this.drizzleSchema = buildSqliteDrizzleSchema(schema, this.tablePrefix);
    } else {
      this.drizzleSchema = buildSqliteDrizzleSchema(schema, this.tablePrefix);
    }

    const db = this.ensureDb();
    const { globalsTableName, tables } = this.drizzleSchema;

    await db.run(
      sql.raw(
        `CREATE TABLE IF NOT EXISTS ${quoteIdent(globalsTableName)} ("slug" TEXT PRIMARY KEY, "data" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
      ),
    );

    for (const meta of Object.values(tables)) {
      const colDefs: string[] = [];
      for (const colMeta of meta.columns.values()) {
        if (colMeta.name === 'id') {
          colDefs.push(`${quoteIdent('id')} TEXT PRIMARY KEY`);
        } else {
          const nullSql = colMeta.notNull ? ' NOT NULL' : '';
          colDefs.push(`${quoteIdent(colMeta.name)} ${colMeta.sqlType}${nullSql}`);
        }
      }

      await db.run(
        sql.raw(
          `CREATE TABLE IF NOT EXISTS ${quoteIdent(meta.tableName)} (${colDefs.join(', ')})`,
        ),
      );

      // Additive column sync for existing tables
      const existingRows = (await db.all(
        sql.raw(`PRAGMA table_info(${quoteIdent(meta.tableName)})`),
      )) as Array<{ name: string }>;
      const existingCols = new Set(existingRows.map((r) => r.name));

      for (const colMeta of meta.columns.values()) {
        if (!existingCols.has(colMeta.name)) {
          await db.run(
            sql.raw(
              `ALTER TABLE ${quoteIdent(meta.tableName)} ADD COLUMN ${quoteIdent(colMeta.name)} ${colMeta.sqlType}`,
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
          await db.run(
            sql.raw(
              `CREATE ${uniqueSql}INDEX IF NOT EXISTS ${quoteIdent(indexName)} ON ${quoteIdent(meta.tableName)} (${quoteIdent(colMeta.name)})`,
            ),
          );
        }
      }
    }
  }

  private combineFilters(
    meta: SqliteTableMeta,
    where?: WhereClause,
    search?: string,
  ): SQL | undefined {
    const parts = [
      buildSqliteWhereSql(meta, where),
      buildSqliteSearchSql(meta, search),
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
      return s.direction === 'desc' ? desc(colMeta.column) : asc(colMeta.column);
    });

    const countRows = await db
      .select({ count: sql<number>`count(*)` })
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
    return row ? this.hydrateRow<T>(meta, row as Record<string, unknown>) : null;
  }

  async findOne<T extends BaseDocument = BaseDocument>(
    collection: string,
    where: WhereClause,
  ): Promise<T | null> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const filterSql = buildSqliteWhereSql(meta, where);
    const rows = await db
      .select()
      .from(meta.table)
      .where(filterSql)
      .limit(1);
    const row = rows[0];
    return row ? this.hydrateRow<T>(meta, row as Record<string, unknown>) : null;
  }

  async create<T extends BaseDocument = BaseDocument>(
    collection: string,
    data: Record<string, unknown>,
  ): Promise<T> {
    const db = this.ensureDb();
    const meta = this.getTableMeta(collection);
    const now = new Date().toISOString();
    const id =
      typeof data.id === 'string' && data.id.length > 0
        ? data.id
        : randomUUID();

    const record: Record<string, unknown> = {
      ...this.pickValues(meta, data),
      id,
    };
    if (meta.hasTimestamps) {
      record.createdAt =
        typeof data.createdAt === 'string' ? data.createdAt : now;
      record.updatedAt =
        typeof data.updatedAt === 'string' ? data.updatedAt : now;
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

    const patch = this.pickValues(meta, data);
    delete patch.id;
    delete patch.createdAt;
    if (meta.hasTimestamps) {
      patch.updatedAt =
        typeof data.updatedAt === 'string'
          ? data.updatedAt
          : new Date().toISOString();
    }

    try {
      const rows = await db
        .update(meta.table)
        .set(patch)
        .where(eq(idCol, id))
        .returning();
      const row = rows[0];
      return row ? this.hydrateRow<T>(meta, row as Record<string, unknown>) : null;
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
    const filterSql = buildSqliteWhereSql(meta, where);
    const rows = await db
      .select({ count: sql<number>`count(*)` })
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
    const parsed =
      typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
    return parsed as T;
  }

  async updateGlobal<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(slug: string, data: Record<string, unknown>): Promise<T> {
    const db = this.ensureDb();
    const { globalsTable } = this.ensureSchema();
    const existing = (await this.getGlobal(slug)) ?? {};
    const updatedAt = new Date().toISOString();
    const merged: Record<string, unknown> = {
      ...existing,
      ...data,
      updatedAt,
    };

    await db
      .insert(globalsTable)
      .values({ slug, data: merged, updatedAt })
      .onConflictDoUpdate({
        target: globalsTable.slug,
        set: { data: merged, updatedAt },
      });

    return merged as T;
  }

  async transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
    const db = this.ensureDb();
    const client = this.client!;
    const drizzleSchema = this.ensureSchema();

    return db.transaction(async (tx) => {
      const scoped = new SqliteDatabaseAdapter(this.options, {
        client,
        db: tx as unknown as SqliteExecutor,
        drizzleSchema,
        isTx: true,
      });
      return fn(scoped);
    });
  }
}

export function sqliteAdapter(
  options: SqliteAdapterOptions,
): SqliteDatabaseAdapter {
  return new SqliteDatabaseAdapter(options);
}
