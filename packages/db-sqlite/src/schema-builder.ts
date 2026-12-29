import { ConfigError, type CollectionConfig, type FieldDefinition, type ResolvedSchema } from '@rvcms/core';
import {
  integer,
  real,
  sqliteTable,
  text,
  type SQLiteColumn,
  type SQLiteTableWithColumns,
} from 'drizzle-orm/sqlite-core';

const SAFE_PREFIX_REGEX = /^(?:[a-zA-Z_][a-zA-Z0-9_]*)?$/;

export interface SqliteColumnMeta {
  name: string;
  column: SQLiteColumn;
  sqlType: 'TEXT' | 'INTEGER' | 'REAL';
  isJson: boolean;
  isBoolean: boolean;
  isSearchable: boolean;
  unique: boolean;
  indexed: boolean;
  notNull: boolean;
}

export interface SqliteTableMeta {
  slug: string;
  tableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: SQLiteTableWithColumns<any>;
  columns: Map<string, SqliteColumnMeta>;
  searchableColumns: SQLiteColumn[];
  hasDrafts: boolean;
  hasTimestamps: boolean;
  hasSoftDelete: boolean;
}

export interface SqliteDrizzleSchema {
  tablePrefix: string;
  globalsTableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  globalsTable: SQLiteTableWithColumns<any>;
  tables: Record<string, SqliteTableMeta>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drizzleTables: Record<string, SQLiteTableWithColumns<any>>;
}

export function validateTablePrefix(tablePrefix: string): string {
  if (!SAFE_PREFIX_REGEX.test(tablePrefix)) {
    throw new ConfigError(
      `Invalid SQLite tablePrefix "${tablePrefix}". Must match ${SAFE_PREFIX_REGEX.source}.`,
    );
  }
  return tablePrefix;
}

function isJsonField(field: FieldDefinition, hasLocalization = false): boolean {
  if (hasLocalization && field.localized) return true;
  switch (field.type) {
    case 'json':
    case 'array':
    case 'blocks':
      return true;
    case 'richtext':
      return (field.format ?? 'tiptap-json') === 'tiptap-json';
    case 'select':
    case 'media':
    case 'relation':
      return Boolean(field.multiple);
    default:
      return false;
  }
}

function isSearchableField(field: FieldDefinition): boolean {
  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'slug':
      return true;
    case 'richtext':
      return (field.format ?? 'tiptap-json') !== 'tiptap-json';
    default:
      return false;
  }
}

function buildCollectionTable(
  collection: CollectionConfig,
  tablePrefix: string,
  hasLocalization = false,
): SqliteTableMeta {
  const tableName = `${tablePrefix}${collection.slug}`;
  const hasDrafts = collection.drafts !== false;
  const hasTimestamps = collection.timestamps !== false;
  const hasSoftDelete = Boolean(collection.softDelete);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columnBuilders: Record<string, any> = {
    id: text('id').primaryKey(),
  };

  const columnSpecs: Array<{
    name: string;
    sqlType: 'TEXT' | 'INTEGER' | 'REAL';
    isJson: boolean;
    isBoolean: boolean;
    isSearchable: boolean;
    unique: boolean;
    indexed: boolean;
    notNull: boolean;
  }> = [
    {
      name: 'id',
      sqlType: 'TEXT',
      isJson: false,
      isBoolean: false,
      isSearchable: false,
      unique: false,
      indexed: false,
      notNull: true,
    },
  ];

  if (hasDrafts) {
    columnBuilders.status = text('status');
    columnBuilders.scheduledPublishAt = text('scheduledPublishAt');
    columnSpecs.push(
      {
        name: 'status',
        sqlType: 'TEXT',
        isJson: false,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
      {
        name: 'scheduledPublishAt',
        sqlType: 'TEXT',
        isJson: false,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
    );
  }

  if (hasTimestamps) {
    columnBuilders.createdAt = text('createdAt').notNull();
    columnBuilders.updatedAt = text('updatedAt').notNull();
    columnSpecs.push(
      {
        name: 'createdAt',
        sqlType: 'TEXT',
        isJson: false,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: true,
      },
      {
        name: 'updatedAt',
        sqlType: 'TEXT',
        isJson: false,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: false,
        notNull: true,
      },
    );
  }

  if (hasSoftDelete) {
    columnBuilders.deletedAt = text('deletedAt');
    columnSpecs.push({
      name: 'deletedAt',
      sqlType: 'TEXT',
      isJson: false,
      isBoolean: false,
      isSearchable: false,
      unique: false,
      indexed: true,
      notNull: false,
    });
  }

  for (const field of collection.fields) {
    const json = isJsonField(field, hasLocalization);
    const searchable = isSearchableField(field);
    let sqlType: 'TEXT' | 'INTEGER' | 'REAL' = 'TEXT';
    let isBoolean = false;

    if (field.type === 'number') {
      if (field.integer) {
        sqlType = 'INTEGER';
        columnBuilders[field.name] = integer(field.name);
      } else {
        sqlType = 'REAL';
        columnBuilders[field.name] = real(field.name);
      }
    } else if (field.type === 'boolean') {
      sqlType = 'INTEGER';
      isBoolean = true;
      columnBuilders[field.name] = integer(field.name, { mode: 'boolean' });
    } else if (json) {
      sqlType = 'TEXT';
      // Store as plain TEXT and handle JSON serialize/parse safely in adapter
      // so legacy non-JSON scalar values (e.g. before enabling localization) never crash reads.
      columnBuilders[field.name] = text(field.name);
    } else {
      sqlType = 'TEXT';
      columnBuilders[field.name] = text(field.name);
    }

    columnSpecs.push({
      name: field.name,
      sqlType,
      isJson: json,
      isBoolean,
      isSearchable: searchable,
      unique: Boolean(field.unique),
      indexed: Boolean(field.indexed || field.unique),
      notNull: false,
    });
  }

  const table = sqliteTable(tableName, columnBuilders);
  const columns = new Map<string, SqliteColumnMeta>();
  const searchableColumns: SQLiteColumn[] = [];

  for (const spec of columnSpecs) {
    const column = table[spec.name as keyof typeof table] as SQLiteColumn;
    columns.set(spec.name, {
      ...spec,
      column,
    });
    if (spec.isSearchable) {
      searchableColumns.push(column);
    }
  }

  return {
    slug: collection.slug,
    tableName,
    table,
    columns,
    searchableColumns,
    hasDrafts,
    hasTimestamps,
    hasSoftDelete,
  };
}

export function buildSqliteDrizzleSchema(
  schema: ResolvedSchema,
  tablePrefix = 'rv_',
): SqliteDrizzleSchema {
  const safePrefix = validateTablePrefix(tablePrefix);
  const globalsTableName = `${safePrefix}globals`;
  const globalsTable = sqliteTable(globalsTableName, {
    slug: text('slug').primaryKey(),
    data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    updatedAt: text('updatedAt').notNull(),
  });

  const tables: Record<string, SqliteTableMeta> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drizzleTables: Record<string, SQLiteTableWithColumns<any>> = {
    [globalsTableName]: globalsTable,
  };

  const hasLocalization = Boolean(schema.localization);
  for (const col of schema.collections) {
    const meta = buildCollectionTable(col, safePrefix, hasLocalization);
    tables[col.slug] = meta;
    drizzleTables[meta.tableName] = meta.table;
  }

  return {
    tablePrefix: safePrefix,
    globalsTableName,
    globalsTable,
    tables,
    drizzleTables,
  };
}
