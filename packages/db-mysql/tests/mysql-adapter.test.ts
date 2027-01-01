import { randomBytes } from 'node:crypto';
import {
  ConfigError,
  ConflictError,
  field,
  resolveConfig,
  RVCMSError,
  type WhereClause,
} from '@rvcms/core';
import { runDatabaseAdapterContractTests } from '@rvcms/core/testing';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
import { createPool } from 'mysql2/promise';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMySqlDrizzleSchema,
  buildMySqlSearchSql,
  buildMySqlWhereSql,
  mysqlAdapter,
} from '../src/index.js';

const dialect = new MySqlDialect();

function makeSchema(prefix = 'rv_') {
  return resolveConfig({
    db: mysqlAdapter({ uri: 'mysql://root:root@localhost:3306/rvcms' }),
    localization: {
      locales: [
        { code: 'en', label: 'English' },
        { code: 'id', label: 'Bahasa Indonesia' },
      ],
      defaultLocale: 'en',
      fallback: true,
    },
    collections: [
      {
        slug: 'posts',
        softDelete: true,
        fields: [
          field.text('title', { required: true, localized: true }),
          field.slug('slug', { required: true, unique: true }),
          field.textarea('summary'),
          field.number('views', { integer: true }),
          field.number('rating'),
          field.boolean('featured'),
          field.date('publishedAt', { includeTime: true }),
          field.json('meta'),
          field.select('tags', {
            multiple: true,
            options: [
              { label: 'News', value: 'news' },
              { label: 'Tech', value: 'tech' },
            ],
          }),
        ],
      },
    ],
  });
}

if (process.env.MYSQL_TEST_URL) {
  const testUrl = process.env.MYSQL_TEST_URL;
  runDatabaseAdapterContractTests(
    { describe, it, beforeEach, afterEach, expect },
    'MySqlDatabaseAdapter (live)',
    async () => {
      const prefix = `rvt_${randomBytes(4).toString('hex')}_`;
      return {
        adapter: mysqlAdapter({ uri: testUrl, tablePrefix: prefix }),
        cleanup: async () => {
          const cleanupPool = createPool({ uri: testUrl });
          try {
            const [rows] = await cleanupPool.query(
              'SELECT TABLE_NAME AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE ?',
              [`${prefix}%`],
            );
            for (const row of rows as Array<{ tableName?: string; TABLENAME?: string }>) {
              const name = row.tableName ?? row.TABLENAME;
              if (name) {
                await cleanupPool.query(`DROP TABLE IF EXISTS \`${name.replaceAll('`', '``')}\``);
              }
            }
          } finally {
            await cleanupPool.end();
          }
        },
      };
    },
  );
}

describe('MySQL schema builder', () => {
  it('maps field types to MySQL-safe column types and validates tablePrefix', () => {
    const adapter = mysqlAdapter({
      uri: 'mysql://root:root@localhost:3306/rvcms',
      tablePrefix: 'cms_',
    });
    expect(adapter.name).toBe('mysql');
    expect(adapter.dialect).toBe('mysql');

    const schema = makeSchema();
    const built = buildMySqlDrizzleSchema(schema, 'cms_');
    expect(built.globalsTableName).toBe('cms_globals');

    const posts = built.tables.posts!;
    expect(posts.tableName).toBe('cms_posts');
    expect(posts.columns.get('id')?.sqlType).toBe('VARCHAR(191)');
    expect(posts.columns.get('status')?.sqlType).toBe('VARCHAR(64)');
    expect(posts.columns.get('scheduledPublishAt')?.sqlType).toBe('DATETIME(3)');
    expect(posts.columns.get('createdAt')?.sqlType).toBe('DATETIME(3)');
    expect(posts.columns.get('deletedAt')?.sqlType).toBe('DATETIME(3)');
    expect(posts.columns.get('slug')?.sqlType).toBe('VARCHAR(255)');
    expect(posts.columns.get('slug')?.unique).toBe(true);
    expect(posts.columns.get('summary')?.sqlType).toBe('LONGTEXT');
    expect(posts.columns.get('title')?.sqlType).toBe('JSON');
    expect(posts.columns.get('title')?.isJson).toBe(true);
    expect(posts.columns.get('views')?.sqlType).toBe('INT');
    expect(posts.columns.get('rating')?.sqlType).toBe('DOUBLE');
    expect(posts.columns.get('featured')?.sqlType).toBe('TINYINT(1)');
    expect(posts.columns.get('featured')?.isBoolean).toBe(true);
    expect(posts.columns.get('publishedAt')?.sqlType).toBe('DATETIME(3)');
    expect(posts.columns.get('meta')?.sqlType).toBe('JSON');
    expect(posts.columns.get('tags')?.sqlType).toBe('JSON');

    expect(() =>
      mysqlAdapter({
        uri: 'mysql://localhost/rvcms',
        tablePrefix: 'rv_; DROP TABLE users; --',
      }),
    ).toThrow(ConfigError);
  });
});

describe('MySQL where & search SQL builder', () => {
  const built = buildMySqlDrizzleSchema(makeSchema(), 'rv_');
  const posts = built.tables.posts!;

  it('compiles all 12 operators and JSON dot-paths safely', () => {
    const eqNull = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { 'meta.score': { equals: null } })!,
    );
    expect(eqNull.sql).toContain("JSON_TYPE(JSON_EXTRACT(`rv_posts`.`meta`, ?)) = 'NULL'");
    expect(eqNull.params).toEqual(['$."score"', '$."score"']);

    const hyphenPath = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { 'title.en-US': { equals: 'Hello' } })!,
    );
    expect(hyphenPath.sql).toContain('JSON_UNQUOTE(JSON_EXTRACT(`rv_posts`.`title`, ?)) = ?');
    expect(hyphenPath.params).toEqual(['$."en-US"', 'Hello']);

    const notEqJson = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { 'meta.tier': { not_equals: 'free' } })!,
    );
    expect(notEqJson.sql).toContain("JSON_TYPE(JSON_EXTRACT(`rv_posts`.`meta`, ?)) = 'NULL'");
    expect(notEqJson.params).toContain('free');

    const jsonContains = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { tags: { contains: 'tech' } })!,
    );
    expect(jsonContains.sql).toContain('JSON_CONTAINS(`rv_posts`.`tags`, ?)');
    expect(jsonContains.params).toEqual(['"tech"']);

    const strContains = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { summary: { contains: '50%_off|deal' } })!,
    );
    expect(strContains.sql).toContain("ESCAPE '|'");
    expect(strContains.params).toEqual(['%50|%|_off||deal%']);

    const startsEnds = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, {
        summary: { starts_with: 'Hi', ends_with: 'Bye' },
      })!,
    );
    expect(startsEnds.params).toEqual(['Hi%', '%Bye']);

    const inEmpty = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { slug: { in: [] } })!,
    );
    expect(inEmpty.sql).toBe('1 = 0');

    const notInEmpty = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { slug: { not_in: [] } })!,
    );
    expect(notInEmpty.sql).toBe('1 = 1');

    const numericJson = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, {
        'meta.score': { gt: 1, gte: 2, lt: 10, lte: 9 },
      })!,
    );
    expect(numericJson.sql).toContain('AS DOUBLE) > ?');
    expect(numericJson.sql).toContain('AS DOUBLE) >= ?');
    expect(numericJson.sql).toContain('AS DOUBLE) < ?');
    expect(numericJson.sql).toContain('AS DOUBLE) <= ?');

    const existsTrue = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { 'meta.author': { exists: true } })!,
    );
    expect(existsTrue.sql).toContain("JSON_TYPE(JSON_EXTRACT(`rv_posts`.`meta`, ?)) != 'NULL'");

    const logical = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, {
        and: [
          { featured: { equals: true } },
          { or: [{ views: { gte: 100 } }, { rating: { gt: 4.5 } }] },
        ],
      })!,
    );
    expect(logical.sql).toContain('and');
    expect(logical.sql).toContain('or');

    const search = dialect.sqlToQuery(buildMySqlSearchSql(posts, 'rvcms_100%')!);
    expect(search.sql).toContain("LOWER(CAST(`rv_posts`.`title` AS CHAR)) LIKE LOWER(?) ESCAPE '|'");
    expect(search.params[0]).toBe('%rvcms|_100|%%');
  });

  it('rejects unknown fields and invalid JSON path segments', () => {
    expect(() =>
      buildMySqlWhereSql(posts, { nonExistent: { equals: 'x' } }),
    ).toThrow(RVCMSError);
    expect(() =>
      buildMySqlWhereSql(posts, { 'meta.bad;segment': { equals: 'x' } }),
    ).toThrow(RVCMSError);
  });
});

describe('MySqlDatabaseAdapter lifecycle & query behavior', () => {
  it('runs InnoDB UTF8MB4 syncSchema with additive ALTER TABLE and index inspection', async () => {
    const executedSql: string[] = [];
    const mockDb = {
      execute: vi.fn(async (query: unknown) => {
        const rendered = dialect.sqlToQuery(query as never);
        executedSql.push(rendered.sql);
        if (rendered.sql.includes('information_schema.columns')) {
          // Pretend `summary` already exists; all other columns are missing
          return [[{ COLUMN_NAME: 'id' }, { column_name: 'summary' }], []];
        }
        if (rendered.sql.includes('information_schema.statistics')) {
          return [[{ INDEX_NAME: 'PRIMARY' }], []];
        }
        return [{ affectedRows: 0 }, []];
      }),
    };

    const schema = makeSchema();
    const adapter = mysqlAdapter({ drizzle: mockDb as never });
    await adapter.init(schema);
    await adapter.connect();
    await adapter.syncSchema(schema);

    expect(
      executedSql.some((q) =>
        q.includes('CREATE TABLE IF NOT EXISTS `rv_globals`') &&
        q.includes('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'),
      ),
    ).toBe(true);
    expect(
      executedSql.some((q) =>
        q.includes('CREATE TABLE IF NOT EXISTS `rv_posts`') &&
        q.includes('`slug` VARCHAR(255)') &&
        q.includes('`summary` LONGTEXT'),
      ),
    ).toBe(true);
    // Additive ALTER TABLE omits already-existing `summary` and never uses IF NOT EXISTS
    const alterStmts = executedSql.filter((q) => q.startsWith('ALTER TABLE `rv_posts`'));
    expect(alterStmts.some((q) => q.includes('ADD COLUMN `title` JSON'))).toBe(true);
    expect(alterStmts.some((q) => q.includes('ADD COLUMN `summary`'))).toBe(false);
    expect(alterStmts.every((q) => !q.includes('IF NOT EXISTS'))).toBe(true);
    // Creates unique index on slug, does NOT create index on JSON/LONGTEXT
    expect(
      executedSql.some((q) =>
        q.includes('CREATE UNIQUE INDEX `idx_rv_posts_slug` ON `rv_posts` (`slug`)'),
      ),
    ).toBe(true);
    expect(executedSql.some((q) => q.includes('idx_rv_posts_summary'))).toBe(false);
    expect(executedSql.some((q) => q.includes('idx_rv_posts_meta'))).toBe(false);
  });

  it('hydrates rows, maps ER_DUP_ENTRY (1062) to ConflictError, checks delete affectedRows, and upserts globals', async () => {
    const storedNow = new Date('2027-01-01T00:00:00.000Z');
    const mockDb = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: 'p1',
                title: '{"en":"Hello","id":"Halo"}',
                slug: 'hello',
                featured: 1,
                publishedAt: storedNow,
                createdAt: storedNow,
                updatedAt: storedNow,
                meta: '{"score":42}',
              },
            ],
          }),
        }),
      })),
      insert: vi.fn(() => ({
        values: () => {
          const err = Object.assign(new Error('Duplicate entry'), {
            code: 'ER_DUP_ENTRY',
            errno: 1062,
          });
          const p = Promise.reject(err) as Promise<unknown> & {
            onDuplicateKeyUpdate: () => Promise<unknown>;
          };
          p.onDuplicateKeyUpdate = async () => [{ affectedRows: 1 }, []];
          return p;
        },
      })),
      delete: vi.fn(() => ({
        where: async () => [{ affectedRows: 1 }, []],
      })),
    };

    const schema = makeSchema();
    const adapter = mysqlAdapter({ drizzle: mockDb as never });
    await adapter.init(schema);
    await adapter.connect();

    const doc = await adapter.findById('posts', 'p1');
    expect(doc?.title).toEqual({ en: 'Hello', id: 'Halo' });
    expect(doc?.meta).toEqual({ score: 42 });
    expect(doc?.featured).toBe(true);
    expect(doc?.publishedAt).toBe('2027-01-01T00:00:00.000Z');

    await expect(adapter.create('posts', { slug: 'hello' })).rejects.toThrow(
      ConflictError,
    );

    expect(await adapter.delete('posts', 'p1')).toBe(true);

    // Silence unhandled rejection on the insert mock returned for updateGlobal
    const onDupMock = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ data: '{"siteName":"Old"}' }],
          }),
        }),
      })),
      insert: vi.fn(() => ({
        values: () => ({
          onDuplicateKeyUpdate: async () => [{ affectedRows: 1 }, []],
        }),
      })),
    };
    const globalAdapter = mysqlAdapter({ drizzle: onDupMock as never });
    await globalAdapter.init(schema);
    await globalAdapter.connect();
    const updatedGlobal = await globalAdapter.updateGlobal('site_settings', {
      tagline: 'New',
    });
    expect(updatedGlobal.siteName).toBe('Old');
    expect(updatedGlobal.tagline).toBe('New');
    expect(typeof updatedGlobal.updatedAt).toBe('string');
  });

  it('enforces SQLi binding, prototype/depth guards, safe index names, URI hardening, and empty update guard', async () => {
    const built = buildMySqlDrizzleSchema(makeSchema(), 'rv_');
    const posts = built.tables.posts!;

    // 1. SQL injection payloads are strictly bound as parameters
    const sqliPayloads = ["' OR 1=1 --", '; DROP TABLE rv_users; --'];
    for (const payload of sqliPayloads) {
      const eqQ = dialect.sqlToQuery(
        buildMySqlWhereSql(posts, { summary: { equals: payload } })!,
      );
      expect(eqQ.sql).not.toContain(payload);
      expect(eqQ.params).toContain(payload);

      const escapedLike = `%${payload.replace(/[|%_]/g, '|$&')}%`;
      const containsQ = dialect.sqlToQuery(
        buildMySqlWhereSql(posts, { summary: { contains: payload } })!,
      );
      expect(containsQ.sql).not.toContain(payload);
      expect(containsQ.params).toContain(escapedLike);

      const searchQ = dialect.sqlToQuery(buildMySqlSearchSql(posts, payload)!);
      expect(searchQ.sql).not.toContain(payload);
      expect(searchQ.params).toContain(escapedLike);

      const inQ = dialect.sqlToQuery(
        buildMySqlWhereSql(posts, { slug: { in: [payload, 'safe'] } })!,
      );
      expect(inQ.sql).not.toContain(payload);
      expect(inQ.params).toContain(payload);
    }

    // 2. Prototype-pollution JSON segments rejected
    for (const badPath of ['meta.__proto__', 'meta.constructor', 'meta.prototype']) {
      expect(() =>
        buildMySqlWhereSql(posts, { [badPath]: { equals: 'x' } }),
      ).toThrow(RVCMSError);
    }

    // 3. Deeply nested where rejected (DoS / stack exhaustion)
    let deepWhere: WhereClause = { slug: { equals: 'leaf' } };
    for (let i = 0; i < 14; i++) {
      deepWhere = { and: [deepWhere] };
    }
    expect(() => buildMySqlWhereSql(posts, deepWhere)).toThrow(RVCMSError);

    // 4. not_in on JSON dot-paths treats JSON NULL consistently
    const notInJson = dialect.sqlToQuery(
      buildMySqlWhereSql(posts, { 'meta.tier': { not_in: ['free', 'trial'] } })!,
    );
    expect(notInJson.sql).toContain("JSON_TYPE(JSON_EXTRACT(`rv_posts`.`meta`, ?)) = 'NULL'");

    // 5. Index names > 64 chars are deterministically hashed to <= 64 chars
    const longCol = 'very_long_indexed_column_name_exceeding_mysql_sixty_four_char_limit';
    const longSchema = resolveConfig({
      db: mysqlAdapter({ uri: 'mysql://root@localhost:3306/rvcms' }),
      collections: [
        {
          slug: 'articles_with_a_very_long_collection_slug_name',
          timestamps: false,
          drafts: false,
          fields: [field.text(longCol, { indexed: true })],
        },
      ],
    });
    const executedSql: string[] = [];
    const mockSchemaDb = {
      execute: vi.fn(async (query: unknown) => {
        const rendered = dialect.sqlToQuery(query as never);
        executedSql.push(rendered.sql);
        if (rendered.sql.includes('information_schema.columns')) {
          return [[{ COLUMN_NAME: 'id' }, { COLUMN_NAME: longCol }], []];
        }
        if (rendered.sql.includes('information_schema.statistics')) {
          return [[{ INDEX_NAME: 'PRIMARY' }], []];
        }
        return [{ affectedRows: 0 }, []];
      }),
    };
    const longAdapter = mysqlAdapter({ drizzle: mockSchemaDb as never });
    await longAdapter.init(longSchema);
    await longAdapter.connect();
    await longAdapter.syncSchema(longSchema);
    const idxStmt = executedSql.find((q) => q.startsWith('CREATE INDEX '));
    expect(idxStmt).toBeDefined();
    const match = idxStmt!.match(/^CREATE INDEX `([^`]+)`/);
    expect(match?.[1]?.length).toBeLessThanOrEqual(64);

    // 6. Unsafe MySQL URIs rejected on connect()
    for (const badUri of [
      'mysql://root@localhost:3306/rvcms?multipleStatements=true',
      'mysql://root@localhost:3306/rvcms?flags=+LOCAL_FILES',
      'mysql://root@localhost:3306/rvcms?allowLoadLocalInfile=1',
      'http://localhost:3306/rvcms',
    ]) {
      const bad = mysqlAdapter({ uri: badUri });
      await expect(bad.connect()).rejects.toThrow(RVCMSError);
    }

    // 7. Empty update on timestamps:false skips db.update().set({})
    const updateSpy = vi.fn();
    const emptyUpdateDb = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ id: 'x1' }],
          }),
        }),
      })),
      update: updateSpy,
    };
    const noTsAdapter = mysqlAdapter({ drizzle: emptyUpdateDb as never });
    await noTsAdapter.init(longSchema);
    await noTsAdapter.connect();
    const unchanged = await noTsAdapter.update(
      'articles_with_a_very_long_collection_slug_name',
      'x1',
      { id: 'ignored', createdAt: 'ignored' },
    );
    expect(unchanged?.id).toBe('x1');
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
