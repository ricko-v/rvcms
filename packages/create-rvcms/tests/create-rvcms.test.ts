import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCleanInstallEnv, runCreateCli } from '../src/cli.js';
import { detectPackageManager } from '../src/scaffold.js';
import { sanitizePackageName } from '../src/templates.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'create-rvcms-test-'));
  tempDirs.push(dir);
  return dir;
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
    expect(logs.join('\n')).toContain('create-rvcms');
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
    expect(pkg.dependencies['@rvcms/core']).toBe('^0.2.0');
    expect(pkg.dependencies['@rvcms/next']).toBe('^0.2.0');
    expect(pkg.dependencies['@rvcms/db-sqlite']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/storage-local']).toBe('^0.1.0');
    expect(pkg.dependencies['@rvcms/email-smtp']).toBeUndefined();
    expect(pkg.devDependencies['@rvcms/cli']).toBe('^0.1.1');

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
    expect(existsSync(join(target, 'src/components/gallery-lightbox.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/components/dynamic-form-embed.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/[slug]/page.tsx'))).toBe(true);
    expect(existsSync(join(target, 'src/app/posts/[slug]/page.tsx'))).toBe(true);

    const layout = await readFile(join(target, 'src/app/layout.tsx'), 'utf8');
    expect(layout).toContain('Instrument_Serif');
    expect(layout).toContain('Plus_Jakarta_Sans');
    expect(layout).toContain('JetBrains_Mono');
    expect(layout).toContain("'--accent': accent");
    expect(layout).toContain("'--bg': bg");
    expect(layout).toContain("getGlobal('site_settings'");
    expect(layout).toContain('VisualEditingBridge');

    const globalsCss = await readFile(join(target, 'src/app/globals.css'), 'utf8');
    expect(globalsCss).toContain('.rv-hero');
    expect(globalsCss).toContain('.rv-cta-banner');
    expect(globalsCss).toContain('.rv-pricing-featured');
    expect(globalsCss).toContain('.rv-faq-details');
    expect(globalsCss).toContain(':user-invalid');

    const lightbox = await readFile(
      join(target, 'src/components/gallery-lightbox.tsx'),
      'utf8',
    );
    expect(lightbox).toContain("closedby: 'any'");
    expect(lightbox).toContain('HTMLDialogElement.prototype');

    const landingBlocks = await readFile(
      join(target, 'src/components/landing-blocks.tsx'),
      'utf8',
    );
    expect(landingBlocks).toContain('rvcmsBlockProps');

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
      expect(landingBlocks).toContain(`case '${blockType}':`);
    }
    expect(landingCfg).toContain("field.text('accentColor'");
    expect(landingCfg).toContain("field.text('backgroundColor'");
    expect(landingCfg).toContain('seoFieldsPlugin()');
    expect(landingCfg).toContain('readingTimePlugin()');
    expect(landingCfg).toContain('aiAssistantPlugin()');
  });

  it('scaffolds blog (postgres + s3 + smtp) and minimal templates', async () => {
    const root = await makeTempDir();

    const blogDir = join(root, 'my-blog');
    expect(
      await runCreateCli(
        [blogDir, '--template', 'blog', '--db', 'postgres', '--storage', 's3', '--email', 'smtp', '--yes'],
        { cwd: root, stdout: () => {}, stderr: () => {}, isTTY: false },
      ),
    ).toBe(0);

    const blogPkg = JSON.parse(await readFile(join(blogDir, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(blogPkg.dependencies['@rvcms/db-postgres']).toBe('^0.1.0');
    expect(blogPkg.dependencies['@rvcms/storage-s3']).toBe('^0.1.0');
    expect(blogPkg.dependencies['@rvcms/email-smtp']).toBe('^0.1.0');
    expect(existsSync(join(blogDir, 'src/app/posts/[slug]/page.tsx'))).toBe(true);

    const config = await readFile(join(blogDir, 'src/cms/rvcms.config.ts'), 'utf8');
    expect(config).toContain('postgresAdapter');
    expect(config).toContain('s3StorageAdapter');
    expect(config).toContain('createSmtpFromEnv');
    expect(config).toContain("field.text('accentColor'");
    expect(config).toContain("field.text('backgroundColor'");
    expect(config).toContain('seoFieldsPlugin()');
    expect(config).toContain('readingTimePlugin()');
    expect(config).toContain('aiAssistantPlugin()');

    const minDir = join(root, 'my-minimal');
    expect(
      await runCreateCli([minDir, '--template', 'minimal', '--yes'], {
        cwd: root,
        stdout: () => {},
        stderr: () => {},
        isTTY: false,
      }),
    ).toBe(0);
    expect(existsSync(join(minDir, 'src/app/page.tsx'))).toBe(true);
    expect(existsSync(join(minDir, 'src/app/[slug]/page.tsx'))).toBe(false);
    const minCfg = await readFile(join(minDir, 'src/cms/rvcms.config.ts'), 'utf8');
    expect(minCfg).toContain("field.text('accentColor'");
    expect(minCfg).toContain("field.text('backgroundColor'");
  });

  it('rejects non-empty directories without --force and invalid flag values', async () => {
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
