import {
  ConfigError,
  type CollectionConfig,
  type FieldDefinition,
  type ResolvedSchema,
} from '@rvcms/core';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  type PgColumn,
  type PgTableWithColumns,
} from 'drizzle-orm/pg-core';

const SAFE_PREFIX_REGEX = /^(?:[a-zA-Z_][a-zA-Z0-9_]*)?$/;

export type PostgresSqlType =
  | 'TEXT'
  | 'INTEGER'
  | 'DOUBLE PRECISION'
  | 'BOOLEAN'
  | 'TIMESTAMPTZ'
  | 'JSONB';

export interface PostgresColumnMeta {
  name: string;
  column: PgColumn;
  sqlType: PostgresSqlType;
  isJson: boolean;
  isDate: boolean;
  isSearchable: boolean;
  unique: boolean;
  indexed: boolean;
  notNull: boolean;
}

export interface PostgresTableMeta {
  slug: string;
  tableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: PgTableWithColumns<any>;
  columns: Map<string, PostgresColumnMeta>;
  searchableColumns: PgColumn[];
  hasDrafts: boolean;
  hasTimestamps: boolean;
  hasSoftDelete: boolean;
}

export interface PostgresDrizzleSchema {
  tablePrefix: string;
  globalsTableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  globalsTable: PgTableWithColumns<any>;
  tables: Record<string, PostgresTableMeta>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drizzleTables: Record<string, PgTableWithColumns<any>>;
}

export function validateTablePrefix(tablePrefix: string): string {
  if (!SAFE_PREFIX_REGEX.test(tablePrefix)) {
    throw new ConfigError(
      `Invalid PostgreSQL tablePrefix "${tablePrefix}". Must match ${SAFE_PREFIX_REGEX.source}.`,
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
): PostgresTableMeta {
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
    sqlType: PostgresSqlType;
    isJson: boolean;
    isDate: boolean;
    isSearchable: boolean;
    unique: boolean;
    indexed: boolean;
    notNull: boolean;
  }> = [
    {
      name: 'id',
      sqlType: 'TEXT',
      isJson: false,
      isDate: false,
      isSearchable: false,
      unique: false,
      indexed: false,
      notNull: true,
    },
  ];

  if (hasDrafts) {
    columnBuilders.status = text('status');
    columnBuilders.scheduledPublishAt = timestamp('scheduledPublishAt', {
      withTimezone: true,
      mode: 'date',
    });
    columnSpecs.push(
      {
        name: 'status',
        sqlType: 'TEXT',
        isJson: false,
        isDate: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
      {
        name: 'scheduledPublishAt',
        sqlType: 'TIMESTAMPTZ',
        isJson: false,
        isDate: true,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
    );
  }

  if (hasTimestamps) {
    columnBuilders.createdAt = timestamp('createdAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull();
    columnBuilders.updatedAt = timestamp('updatedAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull();
    columnSpecs.push(
      {
        name: 'createdAt',
        sqlType: 'TIMESTAMPTZ',
        isJson: false,
        isDate: true,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: true,
      },
      {
        name: 'updatedAt',
        sqlType: 'TIMESTAMPTZ',
        isJson: false,
        isDate: true,
        isSearchable: false,
        unique: false,
        indexed: false,
        notNull: true,
      },
    );
  }

  if (hasSoftDelete) {
    columnBuilders.deletedAt = timestamp('deletedAt', {
      withTimezone: true,
      mode: 'date',
    });
    columnSpecs.push({
      name: 'deletedAt',
      sqlType: 'TIMESTAMPTZ',
      isJson: false,
      isDate: true,
      isSearchable: false,
      unique: false,
      indexed: true,
      notNull: false,
    });
  }

  for (const field of collection.fields) {
    const json = isJsonField(field, hasLocalization);
    const searchable = isSearchableField(field);
    let sqlType: PostgresSqlType = 'TEXT';
    let isDate = false;

    if (field.type === 'number') {
      if (field.integer) {
        sqlType = 'INTEGER';
        columnBuilders[field.name] = integer(field.name);
      } else {
        sqlType = 'DOUBLE PRECISION';
        columnBuilders[field.name] = doublePrecision(field.name);
      }
    } else if (field.type === 'boolean') {
      sqlType = 'BOOLEAN';
      columnBuilders[field.name] = boolean(field.name);
    } else if (field.type === 'date') {
      sqlType = 'TIMESTAMPTZ';
      isDate = true;
      columnBuilders[field.name] = timestamp(field.name, {
        withTimezone: true,
        mode: 'date',
      });
    } else if (json) {
      sqlType = 'JSONB';
      columnBuilders[field.name] = jsonb(field.name);
    } else {
      sqlType = 'TEXT';
      columnBuilders[field.name] = text(field.name);
    }

    columnSpecs.push({
      name: field.name,
      sqlType,
      isJson: json,
      isDate,
      isSearchable: searchable,
      unique: Boolean(field.unique),
      indexed: Boolean(field.indexed || field.unique),
      notNull: false,
    });
  }

  const table = pgTable(tableName, columnBuilders);
  const columns = new Map<string, PostgresColumnMeta>();
  const searchableColumns: PgColumn[] = [];

  for (const spec of columnSpecs) {
    const column = table[spec.name as keyof typeof table] as PgColumn;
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

export function buildPostgresDrizzleSchema(
  schema: ResolvedSchema,
  tablePrefix = 'rv_',
): PostgresDrizzleSchema {
  const safePrefix = validateTablePrefix(tablePrefix);
  const globalsTableName = `${safePrefix}globals`;
  const globalsTable = pgTable(globalsTableName, {
    slug: text('slug').primaryKey(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updatedAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  });

  const tables: Record<string, PostgresTableMeta> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drizzleTables: Record<string, PgTableWithColumns<any>> = {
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
