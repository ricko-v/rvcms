import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.js';
import { loadDotEnvFiles } from '../src/loader.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('@rvcms/cli', () => {
  it('runs schema:check, generate:types, and db:sync against a real TS config and SQLite DB', async () => {
    const dir = await mkdtemp(join(process.cwd(), '.tmp-cli-test-'));
    tempDirs.push(dir);

    const dbFile = join(dir, 'cli-test.sqlite');
    const configPath = join(dir, 'rvcms.config.ts');
    const outPath = join(dir, 'generated', 'rvcms-types.ts');

    await writeFile(
      configPath,
      `
import { defineConfig, field } from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';

export function buildConfig() {
  return defineConfig({
    db: sqliteAdapter({ url: 'file:${dbFile}' }),
    collections: [
      {
        slug: 'articles',
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true }),
        ],
      },
    ],
    globals: [
      {
        slug: 'nav',
        fields: [field.text('brand', { required: true })],
      },
    ],
  });
}
`,
      'utf8',
    );

    const logs: string[] = [];
    const errors: string[] = [];
    const io = {
      cwd: dir,
      stdout: (l: string) => logs.push(l),
      stderr: (l: string) => errors.push(l),
    };

    // 1. schema:check
    const checkCode = await runCli(
      ['schema:check', '--config', configPath],
      io,
    );
    expect(checkCode).toBe(0);
    expect(errors).toEqual([]);
    expect(logs.join('\n')).toContain('Collections: articles');
    expect(logs.join('\n')).toContain('Globals: nav');

    // 2. generate:types
    logs.length = 0;
    const genCode = await runCli(
      ['generate:types', '--config', configPath, '--out', outPath],
      io,
    );
    expect(genCode).toBe(0);
    expect(existsSync(outPath)).toBe(true);
    const content = await readFile(outPath, 'utf8');
    expect(content).toContain('export interface ArticlesDoc extends BaseDocument');
    expect(content).toContain('export interface NavGlobal');

    // 3. db:sync
    logs.length = 0;
    const syncCode = await runCli(['db:sync', '--config', configPath], io);
    expect(syncCode).toBe(0);
    expect(existsSync(dbFile)).toBe(true);
    expect(logs.join('\n')).toContain('Synced 17 collection(s) and 1 global(s) on sqlite.');
  });

  it('returns non-zero exit code for invalid config and unknown commands', async () => {
    const errors: string[] = [];
    const code = await runCli(['unknown:cmd'], {
      stdout: () => {},
      stderr: (l) => errors.push(l),
    });
    expect(code).toBe(1);
    expect(errors[0]).toContain('Unknown command');

    const missingCode = await runCli(
      ['schema:check', '--config', '/tmp/does-not-exist-rvcms.config.ts'],
      {
        stdout: () => {},
        stderr: (l) => errors.push(l),
      },
    );
    expect(missingCode).toBe(1);
  });

  it('scaffolds starter files via init and seeds roles, menus, and sample content idempotently', async () => {
    const dir = await mkdtemp(join(process.cwd(), '.tmp-cli-seed-'));
    tempDirs.push(dir);

    const logs: string[] = [];
    const io = {
      cwd: dir,
      stdout: (l: string) => logs.push(l),
      stderr: () => {},
    };

    // 1. init scaffolds starter files
    expect(await runCli(['init'], io)).toBe(0);
    expect(existsSync(join(dir, 'src/cms/rvcms.config.ts'))).toBe(true);
    expect(existsSync(join(dir, 'src/app/api/cms/[...slug]/route.ts'))).toBe(true);
    expect(existsSync(join(dir, 'src/app/(rvcms)/admin/layout.tsx'))).toBe(true);
    const adminLayout = await readFile(
      join(dir, 'src/app/(rvcms)/admin/layout.tsx'),
      'utf8',
    );
    expect(adminLayout).toContain("import '@rvcms/next/admin.css';");
    expect(existsSync(join(dir, 'src/app/(rvcms)/admin/[[...segments]]/page.tsx'))).toBe(true);
    expect(existsSync(join(dir, '.env.example'))).toBe(true);

    // Re-running init without --force skips existing files
    logs.length = 0;
    expect(await runCli(['init'], io)).toBe(0);
    expect(logs.join('\n')).toContain('Skipped (exists):');

    // 2. seed runs cleanly against the scaffolded config and is idempotent
    const dbFile = join(dir, 'seed-test.sqlite');
    const cfgPath = join(dir, 'rvcms.seed.config.ts');
    await writeFile(
      cfgPath,
      `
import { defineConfig, field } from '@rvcms/core';
import { sqliteAdapter } from '@rvcms/db-sqlite';

export function buildConfig() {
  return defineConfig({
    db: sqliteAdapter({ url: 'file:${dbFile}' }),
    collections: [
      {
        slug: 'categories',
        drafts: false,
        fields: [field.text('name', { required: true }), field.slug('slug', { from: 'name', required: true }), field.textarea('description')],
      },
      {
        slug: 'posts',
        fields: [
          field.text('title', { required: true }),
          field.slug('slug', { from: 'title', required: true }),
          field.textarea('excerpt'),
          field.richtext('content', { format: 'tiptap-json' }),
          field.relation('category', { relationTo: 'categories' }),
          field.boolean('featured'),
          field.date('publishedAt', { includeTime: true }),
        ],
      },
    ],
  });
}
`,
      'utf8',
    );

    logs.length = 0;
    expect(await runCli(['seed', '--config', cfgPath], io)).toBe(0);
    expect(logs.join('\n')).toContain('3 role(s), 2 new menu(s), 2 sample doc(s)');

    // Second seed is idempotent
    logs.length = 0;
    expect(await runCli(['seed', '--config', cfgPath], io)).toBe(0);
    expect(logs.join('\n')).toContain('3 role(s), 0 new menu(s), 0 sample doc(s)');
  });

  it('auto-loads .env.local over .env without overriding existing shell env vars', async () => {
    const dir = await mkdtemp(join(process.cwd(), '.tmp-cli-env-'));
    tempDirs.push(dir);

    await writeFile(
      join(dir, '.env'),
      [
        '# comment',
        'RVCMS_TEST_BASE=from-env',
        'RVCMS_TEST_SHARED=from-env # inline comment',
        'export RVCMS_TEST_QUOTED="hello\\nworld"',
        'RVCMS_TEST_SINGLE=\'keep # hash\'',
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      join(dir, '.env.local'),
      [
        'RVCMS_TEST_SHARED=from-env-local',
        'RVCMS_TEST_SHELL=should-not-override',
      ].join('\n'),
      'utf8',
    );

    const targetEnv: NodeJS.ProcessEnv = { RVCMS_TEST_SHELL: 'from-shell' };
    const loaded = loadDotEnvFiles(dir, targetEnv);
    expect(loaded).toHaveLength(2);
    expect(targetEnv.RVCMS_TEST_BASE).toBe('from-env');
    expect(targetEnv.RVCMS_TEST_SHARED).toBe('from-env-local');
    expect(targetEnv.RVCMS_TEST_QUOTED).toBe('hello\nworld');
    expect(targetEnv.RVCMS_TEST_SINGLE).toBe('keep # hash');
    expect(targetEnv.RVCMS_TEST_SHELL).toBe('from-shell');
  });
});
