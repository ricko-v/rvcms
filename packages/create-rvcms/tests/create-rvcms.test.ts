import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCleanInstallEnv, runCreateCli } from '../src/cli.js';
import {
  PromptCancelledError,
  promptConfirm,
  promptSelect,
} from '../src/prompts.js';
import { detectPackageManager } from '../src/scaffold.js';
import { sanitizePackageName } from '../src/templates.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'create-rvcms-test-'));
  tempDirs.push(dir);
  return dir;
}

function createMockTtyStreams() {
  const input = new PassThrough() as PassThrough & NodeJS.ReadStream & {
    setRawMode: ReturnType<typeof vi.fn>;
    isRaw: boolean;
  };
  input.isTTY = true;
  input.isRaw = false;
  input.setRawMode = vi.fn((mode: boolean) => {
    input.isRaw = mode;
    return input;
  });

  const output = new PassThrough() as PassThrough & NodeJS.WriteStream;
  output.isTTY = true;
  output.columns = 80;
  let captured = '';
  output.on('data', (chunk) => {
    captured += chunk.toString('utf8');
  });

  const sendKeys = async (keys: string[]) => {
    for (const key of keys) {
      await new Promise((r) => setTimeout(r, 5));
      input.write(key);
    }
  };

  return {
    input,
    output,
    getOutput: () => captured,
    sendKeys,
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('create-rvcms', () => {
  it('prints help text with --help and detects package managers', async () => {
    const logs: string[] = [];
    const code = await runCreateCli(['--help'], {
      stdout: (l) => logs.push(l),
      stderr: () => {},
      isTTY: false,
    });
    expect(code).toBe(0);
    const help = logs.join('\n');
    expect(help).toContain('create-rvcms');
    expect(help).toContain('Starter template: landing (default: landing)');
    expect(help).toContain('Database adapter: sqlite | postgres | mysql (default: sqlite)');
    expect(detectPackageManager('pnpm/12.15.0 npm/?')).toBe('pnpm');
    expect(detectPackageManager('yarn/4.0.0')).toBe('yarn');
    expect(detectPackageManager('bun/1.2.0')).toBe('bun');
    expect(detectPackageManager('npm/10.0.0')).toBe('npm');
    expect(sanitizePackageName('My Cool App!')).toBe('my-cool-app');
  });

  it('scaffolds landing template (sqlite + local + console) with admin.css and safe draft routes', async () => {
    const root = await makeTempDir();
    const target = join(root, 'my-landing');
    const code = await runCreateCli(
      [target, '--template', 'landing', '--db', 'sqlite', '--storage', 'local', '--email', 'console', '--pm', 'pnpm', '--yes'],
      { cwd: root, stdout: () => {}, stderr: () => {}, isTTY: false },
    );
    expect(code).toBe(0);

    const pkg = JSON.parse(await readFile(join(target, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.dependencies['@rvcms/core']).toBe('^0.5.0');
    expect(pkg.dependencies['@rvcms/next']).toBe('^0.5.0');
    expect(pkg.dependencies['@rvcms/db-sqlite']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/storage-local']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/email-smtp']).toBeUndefined();
    expect(pkg.devDependencies['@rvcms/cli']).toBe('^0.2.0');

    const adminLayout = await readFile(
      join(target, 'src/app/(rvcms)/admin/layout.tsx'),
      'utf8',
    );
    expect(adminLayout).toContain("import '@rvcms/next/admin.css';");

    const nextConfig = await readFile(join(target, 'next.config.ts'), 'utf8');
    expect(nextConfig).toContain('poweredByHeader: false');
    expect(nextConfig).toContain('X-Frame-Options');
    expect(nextConfig).toContain('SAMEORIGIN');

    const draftEnable = await readFile(
      join(target, 'src/app/api/cms/draft/enable/route.ts'),
      'utf8',
    );
    expect(draftEnable).toContain('sanitizeRelativeRedirect');

    expect(existsSync(join(target, 'src/components/landing-blocks.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/[slug]/page.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/posts/page.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/posts/[slug]/page.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/sitemap.ts'))).toBe(true);
    expect(existsSync(join(target, 'src/app/robots.ts'))).toBe(true);

    const postsIndex = await readFile(join(target, 'src/app/posts/page.tsx'), 'utf8');
    expect(postsIndex).toContain('RVCMSThemeShell');
    expect(postsIndex).toContain('resolveSiteThemeForRequest');
    expect(postsIndex).toContain('resolveSiteNavLinks');
    expect(postsIndex).toContain('navLinks={navLinks}');
    expect(postsIndex).toContain('safeThemeMediaUrl');
    expect(postsIndex).toContain('rv-posts-grid');

    for (const rel of [
      'src/app/page.tsx',
      'src/app/[slug]/page.tsx',
      'src/app/posts/[slug]/page.tsx',
    ]) {
      const src = await readFile(join(target, rel), 'utf8');
      expect(src).toContain('resolveSiteNavLinks');
      expect(src).toContain('navLinks={navLinks}');
    }

    const sitemapFile = await readFile(join(target, 'src/app/sitemap.ts'), 'utf8');
    expect(sitemapFile).toContain('generateRVCMSSitemap');
    expect(sitemapFile).toContain('NEXT_PUBLIC_SITE_URL');

    const robotsFile = await readFile(join(target, 'src/app/robots.ts'), 'utf8');
    expect(robotsFile).toContain('generateRVCMSRobots');
    expect(robotsFile).toContain('NEXT_PUBLIC_SITE_URL');

    const envExample = await readFile(join(target, '.env.example'), 'utf8');
    expect(envExample).toContain('NEXT_PUBLIC_SITE_URL=http://localhost:3000');

    const layout = await readFile(join(target, 'src/app/layout.tsx'), 'utf8');
    expect(layout).toContain("import '@rvcms/next/themes.css';");
    expect(layout).toContain('Instrument_Serif');
    expect(layout).toContain('Plus_Jakarta_Sans');
    expect(layout).toContain('JetBrains_Mono');
    expect(layout).toContain("'--accent': accent");
    expect(layout).toContain("'--bg': bg");
    expect(layout).toContain('getResolvedSiteTheme()');
    expect(layout).toContain('generateMetadata');
    expect(layout).toContain('sanitizeGaMeasurementId');
    expect(layout).toContain('sanitizeMetaPixelId');
    expect(layout).toContain('VisualEditingBridge');

    const landingBlocks = await readFile(
      join(target, 'src/components/landing-blocks.tsx'),
      'utf8',
    );
    expect(landingBlocks).toContain('RVCMSBlockRenderer');
    expect(landingBlocks).toContain("from '@rvcms/next/themes'");

    const homePage = await readFile(join(target, 'src/app/page.tsx'), 'utf8');
    expect(homePage).toContain('RVCMSThemeShell');
    expect(homePage).toContain('resolveSiteThemeForRequest');
    expect(homePage).toContain('whatsappNumber');
    expect(homePage).toContain('socialLinks');

    const landingCfg = await readFile(join(target, 'src/cms/rvcms.config.ts'), 'utf8');
    const expectedBlocks = [
      'hero',
      'features',
      'stats',
      'split',
      'testimonials',
      'richtext',
      'pricing',
      'posts',
      'gallery',
      'faq',
      'form',
      'cta',
    ];
    for (const blockType of expectedBlocks) {
      expect(landingCfg).toContain(`type: '${blockType}'`);
    }
    expect(landingCfg).toContain("field.text('avatarUrl'");
    expect(landingCfg).toContain("field.text('backgroundImageUrl'");
    expect(landingCfg).not.toContain("field.text('accentColor'");
    expect(landingCfg).not.toContain("field.text('backgroundColor'");
    expect(landingCfg).toContain('seoFieldsPlugin()');
    expect(landingCfg).toContain('readingTimePlugin()');
    expect(landingCfg).toContain('aiAssistantPlugin()');
    expect(landingCfg).toContain("field.text('logoUrl'");
    expect(landingCfg).toContain("field.text('faviconUrl'");
    expect(landingCfg).toContain("field.text('whatsappNumber'");
    expect(landingCfg).toContain("field.text('instagramUrl'");
    expect(landingCfg).toContain("field.text('googleAnalyticsId'");
    expect(landingCfg).not.toContain('minimal-writer');

    const globalsCss = await readFile(join(target, 'src/app/globals.css'), 'utf8');
    expect(globalsCss).not.toContain('.rv-sticky-header');
    expect(globalsCss).not.toContain('.rv-hero');
    expect(globalsCss).not.toContain('.rv-pricing-card');
  });

  it('scaffolds landing with postgres + s3 + smtp and mysql adapters', async () => {
    const root = await makeTempDir();

    const pgDir = join(root, 'my-pg');
    expect(
      await runCreateCli(
        [pgDir, '--template', 'landing', '--db', 'postgres', '--storage', 's3', '--email', 'smtp', '--yes'],
        { cwd: root, stdout: () => {}, stderr: () => {}, isTTY: false },
      ),
    ).toBe(0);

    const pgPkg = JSON.parse(await readFile(join(pgDir, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(pgPkg.dependencies['@rvcms/db-postgres']).toBe('^0.1.0');
    expect(pgPkg.dependencies['@rvcms/storage-s3']).toBe('^0.1.0');
    expect(pgPkg.dependencies['@rvcms/email-smtp']).toBe('^0.1.0');
    expect(existsSync(join(pgDir, 'src/app/posts/[slug]/page.tsx'))).toBe(true);

    const config = await readFile(join(pgDir, 'src/cms/rvcms.config.ts'), 'utf8');
    expect(config).toContain('postgresAdapter');
    expect(config).toContain('s3StorageAdapter');
    expect(config).toContain('createSmtpFromEnv');
    expect(config).not.toContain("field.text('accentColor'");
    expect(config).not.toContain("field.text('backgroundColor'");
    expect(config).toContain('seoFieldsPlugin()');
    expect(config).toContain('readingTimePlugin()');
    expect(config).toContain('aiAssistantPlugin()');

    const mysqlDir = join(root, 'my-mysql');
    expect(
      await runCreateCli(
        [mysqlDir, '--template', 'landing', '--db', 'mysql', '--yes'],
        { cwd: root, stdout: () => {}, stderr: () => {}, isTTY: false },
      ),
    ).toBe(0);
    const mysqlPkg = JSON.parse(await readFile(join(mysqlDir, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(mysqlPkg.dependencies['@rvcms/db-mysql']).toBe('^0.1.0');
    const mysqlCfg = await readFile(join(mysqlDir, 'src/cms/rvcms.config.ts'), 'utf8');
    expect(mysqlCfg).toContain("from '@rvcms/db-mysql'");
    expect(mysqlCfg).toContain('mysqlAdapter');
    const mysqlNextCfg = await readFile(join(mysqlDir, 'next.config.ts'), 'utf8');
    expect(mysqlNextCfg).toContain("serverExternalPackages: ['mysql2']");
  });

  it('rejects removed templates, non-empty directories without --force, and invalid flag values', async () => {
    const root = await makeTempDir();
    const target = join(root, 'existing');
    await runCreateCli([target, '--yes'], {
      cwd: root,
      stdout: () => {},
      stderr: () => {},
      isTTY: false,
    });
    await writeFile(join(target, 'keep.txt'), 'hello', 'utf8');

    const errs: string[] = [];
    const failCode = await runCreateCli([target, '--yes'], {
      cwd: root,
      stdout: () => {},
      stderr: (l) => errs.push(l),
      isTTY: false,
    });
    expect(failCode).toBe(1);
    expect(errs.join('\n')).toContain('not empty');

    expect(
      await runCreateCli([target, '--yes', '--force'], {
        cwd: root,
        stdout: () => {},
        stderr: () => {},
        isTTY: false,
      }),
    ).toBe(0);

    errs.length = 0;
    const badFlagCode = await runCreateCli([join(root, 'x'), '--db', 'oracle', '--yes'], {
      cwd: root,
      stdout: () => {},
      stderr: (l) => errs.push(l),
      isTTY: false,
    });
    expect(badFlagCode).toBe(1);
    expect(errs.join('\n')).toContain('Invalid database');

    for (const removed of ['minimal', 'blog']) {
      errs.length = 0;
      const removedCode = await runCreateCli(
        [join(root, `x-${removed}`), '--template', removed, '--yes'],
        { cwd: root, stdout: () => {}, stderr: (l) => errs.push(l), isTTY: false },
      );
      expect(removedCode).toBe(1);
      expect(errs.join('\n')).toContain('Invalid template');
    }
  });

  it('supports arrow keys, j/k, numeric shortcuts, wrap-around, and Ctrl+C in promptSelect', async () => {
    const options = [
      { value: 'a', label: 'Alpha', hint: 'First' },
      { value: 'b', label: 'Beta', hint: 'Second' },
      { value: 'c', label: 'Gamma', hint: 'Third' },
    ] as const;

    // Arrow down twice -> c, arrow down wraps -> a, arrow up wraps -> c, Enter -> c
    const s1 = createMockTtyStreams();
    const p1 = promptSelect({
      message: 'Pick one',
      options,
      defaultValue: 'a',
      streams: { input: s1.input, output: s1.output, color: false },
    });
    await s1.sendKeys(['\x1b[B', '\x1b[B', '\x1b[B', '\x1b[A', '\r']);
    expect(await p1).toBe('c');
    expect(s1.input.setRawMode).toHaveBeenCalledWith(true);
    expect(s1.input.setRawMode).toHaveBeenLastCalledWith(false);
    expect(s1.getOutput()).toContain('\x1b[?25h');
    expect(s1.getOutput()).toContain('✔ Pick one · Gamma');

    // j/k navigation + numeric shortcut '2'
    const s2 = createMockTtyStreams();
    const p2 = promptSelect({
      message: 'Pick shortcut',
      options,
      defaultValue: 'a',
      streams: { input: s2.input, output: s2.output, color: false },
    });
    await s2.sendKeys(['j', 'k', '2', '\r']);
    expect(await p2).toBe('b');

    // Ctrl+C cancels and restores cursor / raw mode
    const s3 = createMockTtyStreams();
    const p3 = promptSelect({
      message: 'Cancel me',
      options,
      defaultValue: 'a',
      streams: { input: s3.input, output: s3.output, color: false },
    });
    await s3.sendKeys(['\u0003']);
    await expect(p3).rejects.toBeInstanceOf(PromptCancelledError);
    expect(s3.input.setRawMode).toHaveBeenLastCalledWith(false);
    expect(s3.getOutput()).toContain('\x1b[?25h');
    expect(s3.getOutput()).toContain('✖ Cancel me · Cancelled');
  });

  it('supports interactive Yes/No toggling and Ctrl+C in promptConfirm', async () => {
    const s1 = createMockTtyStreams();
    const p1 = promptConfirm({
      message: 'Install?',
      defaultValue: true,
      streams: { input: s1.input, output: s1.output, color: false },
    });
    await s1.sendKeys(['\r']);
    expect(await p1).toBe(true);
    expect(s1.getOutput()).toContain('✔ Install? · Yes');

    const s2 = createMockTtyStreams();
    const p2 = promptConfirm({
      message: 'Install?',
      defaultValue: true,
      streams: { input: s2.input, output: s2.output, color: false },
    });
    await s2.sendKeys(['\x1b[C', '\r']);
    expect(await p2).toBe(false);
    expect(s2.getOutput()).toContain('✔ Install? · No');

    const s3 = createMockTtyStreams();
    const p3 = promptConfirm({
      message: 'Install?',
      defaultValue: false,
      streams: { input: s3.input, output: s3.output, color: false },
    });
    await s3.sendKeys(['n', '\r']);
    expect(await p3).toBe(false);

    const s4 = createMockTtyStreams();
    const p4 = promptConfirm({
      message: 'Install?',
      defaultValue: true,
      streams: { input: s4.input, output: s4.output, color: false },
    });
    await s4.sendKeys(['\u0003']);
    await expect(p4).rejects.toBeInstanceOf(PromptCancelledError);
    expect(s4.input.setRawMode).toHaveBeenLastCalledWith(false);
    expect(s4.getOutput()).toContain('\x1b[?25h');
  });

  it('runs full interactive wizard in TTY mode and scaffolds selected options', async () => {
    const root = await makeTempDir();
    const tty = createMockTtyStreams();
    const logs: string[] = [];

    const cliPromise = runCreateCli([], {
      cwd: root,
      isTTY: true,
      stdin: tty.input,
      stdoutStream: tty.output,
      stdout: (line) => logs.push(line),
      stderr: (line) => logs.push(line),
    });

    // 1. Project directory: "interactive-app" + Enter
    // 2. Starter template: Enter (landing)
    // 3. Database: down (mysql) + Enter
    // 4. Storage: down (s3) + Enter
    // 5. Email: down (smtp) + Enter
    // 6. Package manager: '1' (pnpm) + Enter
    // 7. Install dependencies: right (No) + Enter
    await tty.sendKeys([
      'interactive-app\n',
      '\r',
      '\x1b[B', '\r',
      '\x1b[B', '\r',
      '\x1b[B', '\r',
      '1', '\r',
      '\x1b[C', '\r',
    ]);

    const code = await cliPromise;
    expect(code).toBe(0);

    const target = join(root, 'interactive-app');
    expect(existsSync(target)).toBe(true);
    const pkg = JSON.parse(await readFile(join(target, 'package.json'), 'utf8')) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(pkg.name).toBe('interactive-app');
    expect(pkg.dependencies['@rvcms/db-mysql']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/storage-s3']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/email-smtp']).toBe('^0.1.0');
    const nextConfig = await readFile(join(target, 'next.config.ts'), 'utf8');
    expect(nextConfig).toContain("serverExternalPackages: ['mysql2']");
    expect(logs.join('\n')).toContain('Template: landing | DB: mysql | Storage: s3 | Email: smtp');
  });

  it('exits with code 130 without scaffolding when cancelled via Ctrl+C', async () => {
    const root = await makeTempDir();
    const tty = createMockTtyStreams();
    const logs: string[] = [];

    const cliPromise = runCreateCli(['cancelled-app'], {
      cwd: root,
      isTTY: true,
      stdin: tty.input,
      stdoutStream: tty.output,
      stdout: (line) => logs.push(line),
      stderr: (line) => logs.push(line),
    });

    await tty.sendKeys(['\u0003']);
    const code = await cliPromise;
    expect(code).toBe(130);
    expect(logs.join('\n')).toContain('Setup cancelled.');
    expect(existsSync(join(root, 'cancelled-app'))).toBe(false);
  });

  it('strips leaked npm_config_* flags like allow_scripts before spawning install', () => {
    const cleaned = buildCleanInstallEnv({
      PATH: '/usr/bin',
      HOME: '/home/dev',
      npm_config_registry: 'https://registry.npmjs.org/',
      npm_config_allow_scripts: 'true',
      NPM_CONFIG_ALLOW_SCRIPTS: 'all',
      npm_lifecycle_event: 'npx',
      npm_package_name: 'create-rvcms',
      npm_execpath: '/usr/lib/node_modules/npm/bin/npm-cli.js',
      npm_node_execpath: '/usr/bin/node',
      npm_command: 'exec',
      INIT_CWD: '/tmp',
    });
    expect(cleaned.PATH).toBe('/usr/bin');
    expect(cleaned.HOME).toBe('/home/dev');
    expect(cleaned.npm_config_registry).toBe('https://registry.npmjs.org/');
    expect(cleaned.npm_config_allow_scripts).toBeUndefined();
    expect(cleaned.NPM_CONFIG_ALLOW_SCRIPTS).toBeUndefined();
    expect(cleaned.npm_lifecycle_event).toBeUndefined();
    expect(cleaned.npm_package_name).toBeUndefined();
    expect(cleaned.npm_execpath).toBeUndefined();
    expect(cleaned.npm_node_execpath).toBeUndefined();
    expect(cleaned.npm_command).toBeUndefined();
    expect(cleaned.INIT_CWD).toBeUndefined();
  });
});
