import {
  ConfigError,
  type CollectionConfig,
  type FieldDefinition,
  type ResolvedSchema,
} from '@rvcms/core';
import {
  boolean,
  datetime,
  double,
  int,
  json,
  longtext,
  mysqlTable,
  varchar,
  type MySqlColumn,
  type MySqlTableWithColumns,
} from 'drizzle-orm/mysql-core';

const SAFE_PREFIX_REGEX = /^(?:[a-zA-Z_][a-zA-Z0-9_]*)?$/;

export type MySqlSqlType =
  | 'VARCHAR(191)'
  | 'VARCHAR(255)'
  | 'VARCHAR(64)'
  | 'LONGTEXT'
  | 'INT'
  | 'DOUBLE'
  | 'TINYINT(1)'
  | 'DATETIME(3)'
  | 'JSON';

export interface MySqlColumnMeta {
  name: string;
  column: MySqlColumn;
  sqlType: MySqlSqlType;
  isJson: boolean;
  isDate: boolean;
  isBoolean: boolean;
  isSearchable: boolean;
  unique: boolean;
  indexed: boolean;
  notNull: boolean;
}

export interface MySqlTableMeta {
  slug: string;
  tableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: MySqlTableWithColumns<any>;
  columns: Map<string, MySqlColumnMeta>;
  searchableColumns: MySqlColumn[];
  hasDrafts: boolean;
  hasTimestamps: boolean;
  hasSoftDelete: boolean;
}

export interface MySqlDrizzleSchema {
  tablePrefix: string;
  globalsTableName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  globalsTable: MySqlTableWithColumns<any>;
  tables: Record<string, MySqlTableMeta>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drizzleTables: Record<string, MySqlTableWithColumns<any>>;
}

export function validateTablePrefix(tablePrefix: string): string {
  if (!SAFE_PREFIX_REGEX.test(tablePrefix)) {
    throw new ConfigError(
      `Invalid MySQL tablePrefix "${tablePrefix}". Must match ${SAFE_PREFIX_REGEX.source}.`,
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
): MySqlTableMeta {
  const tableName = `${tablePrefix}${collection.slug}`;
  const hasDrafts = collection.drafts !== false;
  const hasTimestamps = collection.timestamps !== false;
  const hasSoftDelete = Boolean(collection.softDelete);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columnBuilders: Record<string, any> = {
    id: varchar('id', { length: 191 }).primaryKey(),
  };

  const columnSpecs: Array<{
    name: string;
    sqlType: MySqlSqlType;
    isJson: boolean;
    isDate: boolean;
    isBoolean: boolean;
    isSearchable: boolean;
    unique: boolean;
    indexed: boolean;
    notNull: boolean;
  }> = [
    {
      name: 'id',
      sqlType: 'VARCHAR(191)',
      isJson: false,
      isDate: false,
      isBoolean: false,
      isSearchable: false,
      unique: false,
      indexed: false,
      notNull: true,
    },
  ];

  if (hasDrafts) {
    columnBuilders.status = varchar('status', { length: 64 });
    columnBuilders.scheduledPublishAt = datetime('scheduledPublishAt', {
      mode: 'date',
      fsp: 3,
    });
    columnSpecs.push(
      {
        name: 'status',
        sqlType: 'VARCHAR(64)',
        isJson: false,
        isDate: false,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
      {
        name: 'scheduledPublishAt',
        sqlType: 'DATETIME(3)',
        isJson: false,
        isDate: true,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: false,
      },
    );
  }

  if (hasTimestamps) {
    columnBuilders.createdAt = datetime('createdAt', {
      mode: 'date',
      fsp: 3,
    }).notNull();
    columnBuilders.updatedAt = datetime('updatedAt', {
      mode: 'date',
      fsp: 3,
    }).notNull();
    columnSpecs.push(
      {
        name: 'createdAt',
        sqlType: 'DATETIME(3)',
        isJson: false,
        isDate: true,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: true,
        notNull: true,
      },
      {
        name: 'updatedAt',
        sqlType: 'DATETIME(3)',
        isJson: false,
        isDate: true,
        isBoolean: false,
        isSearchable: false,
        unique: false,
        indexed: false,
        notNull: true,
      },
    );
  }

  if (hasSoftDelete) {
    columnBuilders.deletedAt = datetime('deletedAt', {
      mode: 'date',
      fsp: 3,
    });
    columnSpecs.push({
      name: 'deletedAt',
      sqlType: 'DATETIME(3)',
      isJson: false,
      isDate: true,
      isBoolean: false,
      isSearchable: false,
      unique: false,
      indexed: true,
      notNull: false,
    });
  }

  for (const field of collection.fields) {
    const isJson = isJsonField(field, hasLocalization);
    const searchable = isSearchableField(field);
    const isUnique = Boolean(field.unique);
    const isIndexed = Boolean(field.indexed || field.unique);
    let sqlType: MySqlSqlType = 'LONGTEXT';
    let isDate = false;
    let isBoolean = false;

    if (field.type === 'number') {
      if (field.integer) {
        sqlType = 'INT';
        columnBuilders[field.name] = int(field.name);
      } else {
        sqlType = 'DOUBLE';
        columnBuilders[field.name] = double(field.name);
      }
    } else if (field.type === 'boolean') {
      sqlType = 'TINYINT(1)';
      isBoolean = true;
      columnBuilders[field.name] = boolean(field.name);
    } else if (field.type === 'date') {
      sqlType = 'DATETIME(3)';
      isDate = true;
      columnBuilders[field.name] = datetime(field.name, {
        mode: 'date',
        fsp: 3,
      });
    } else if (isJson) {
      sqlType = 'JSON';
      columnBuilders[field.name] = json(field.name);
    } else if (isUnique || isIndexed) {
      sqlType = 'VARCHAR(255)';
      columnBuilders[field.name] = varchar(field.name, { length: 255 });
    } else {
      sqlType = 'LONGTEXT';
      columnBuilders[field.name] = longtext(field.name);
    }

    columnSpecs.push({
      name: field.name,
      sqlType,
      isJson,
      isDate,
      isBoolean,
      isSearchable: searchable,
      unique: isUnique,
      indexed: isIndexed,
      notNull: false,
    });
  }

  const table = mysqlTable(tableName, columnBuilders);
  const columns = new Map<string, MySqlColumnMeta>();
  const searchableColumns: MySqlColumn[] = [];

  for (const spec of columnSpecs) {
    const column = table[spec.name as keyof typeof table] as MySqlColumn;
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

export function buildMySqlDrizzleSchema(
  schema: ResolvedSchema,
  tablePrefix = 'rv_',
): MySqlDrizzleSchema {
  const safePrefix = validateTablePrefix(tablePrefix);
  const globalsTableName = `${safePrefix}globals`;
  const globalsTable = mysqlTable(globalsTableName, {
    slug: varchar('slug', { length: 191 }).primaryKey(),
    data: json('data').$type<Record<string, unknown>>().notNull(),
    updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
  });

  const tables: Record<string, MySqlTableMeta> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drizzleTables: Record<string, MySqlTableWithColumns<any>> = {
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
