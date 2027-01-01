import { spawn } from 'node:child_process';
import { relative } from 'node:path';
import {
  PromptCancelledError,
  promptConfirm,
  promptSelect,
  promptText,
  type SelectOption,
} from './prompts.js';
import { detectPackageManager, scaffoldProject } from './scaffold.js';
import type {
  DatabaseChoice,
  EmailChoice,
  PackageManagerChoice,
  StorageChoice,
  TemplateChoice,
} from './types.js';

export interface CreateCliIo {
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
  stdin?: NodeJS.ReadStream;
  stdoutStream?: NodeJS.WriteStream;
  cwd?: string;
  isTTY?: boolean;
}

const VALID_DBS: readonly DatabaseChoice[] = ['sqlite', 'postgres', 'mysql'];
const VALID_STORAGES: readonly StorageChoice[] = ['local', 's3'];
const VALID_EMAILS: readonly EmailChoice[] = ['console', 'smtp'];
const VALID_TEMPLATES: readonly TemplateChoice[] = ['landing'];
const VALID_PMS: readonly PackageManagerChoice[] = ['pnpm', 'npm', 'yarn', 'bun'];

const TEMPLATE_OPTIONS: readonly SelectOption<TemplateChoice>[] = [
  {
    value: 'landing',
    label: 'Landing',
    hint: '6 built-in themes, 12 blocks & blog',
  },
];

const DATABASE_OPTIONS: readonly SelectOption<DatabaseChoice>[] = [
  {
    value: 'sqlite',
    label: 'SQLite / LibSQL',
    hint: 'Zero-config local file or Turso',
  },
  {
    value: 'mysql',
    label: 'MySQL / MariaDB',
    hint: 'mysql2 pool (MySQL 8/9 & MariaDB)',
  },
  {
    value: 'postgres',
    label: 'PostgreSQL',
    hint: 'pg / Neon / Supabase',
  },
];

const STORAGE_OPTIONS: readonly SelectOption<StorageChoice>[] = [
  {
    value: 'local',
    label: 'Local filesystem',
    hint: 'Stores uploads in ./uploads',
  },
  {
    value: 's3',
    label: 'S3-compatible',
    hint: 'AWS S3, Cloudflare R2, or MinIO',
  },
];

const EMAIL_OPTIONS: readonly SelectOption<EmailChoice>[] = [
  {
    value: 'console',
    label: 'Console (dev)',
    hint: 'Prints emails to terminal',
  },
  {
    value: 'smtp',
    label: 'SMTP',
    hint: 'Nodemailer SMTP server',
  },
];

const PACKAGE_MANAGER_OPTIONS: readonly SelectOption<PackageManagerChoice>[] = [
  { value: 'pnpm', label: 'pnpm' },
  { value: 'npm', label: 'npm' },
  { value: 'yarn', label: 'yarn' },
  { value: 'bun', label: 'bun' },
];

const HELP_TEXT = `
create-rvcms — Scaffold a Next.js App Router app with rvcms

Usage:
  create-rvcms [project-dir] [options]

Options:
  --template <name>   Starter template: landing (default: landing)
  --db <adapter>      Database adapter: sqlite | postgres | mysql (default: sqlite)
  --storage <adapter> Storage adapter: local | s3 (default: local)
  --email <adapter>   Email adapter: console | smtp (default: console)
  --pm <manager>      Package manager: pnpm | npm | yarn | bun (auto-detected)
  --install           Install dependencies automatically
  --no-install        Skip automatic dependency installation
  -y, --yes           Skip interactive prompts and use defaults/flags
  --force             Overwrite files in a non-empty target directory
  -h, --help          Show this help message
`.trim();

function parseFlag(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1) return undefined;
  return argv[idx + 1];
}

function getPositionalDir(argv: string[]): string | undefined {
  const valueFlags = new Set(['--template', '--db', '--storage', '--email', '--pm']);
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (valueFlags.has(token)) {
      i += 1;
      continue;
    }
    if (token.startsWith('-')) continue;
    return token;
  }
  return undefined;
}

function assertValidChoice<T extends string>(
  value: string,
  allowed: readonly T[],
  label: string,
): T {
  if ((allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new Error(
    `Invalid ${label} "${value}". Expected one of: ${allowed.join(', ')}.`,
  );
}

const PRESERVED_NPM_CONFIG_KEYS = new Set([
  'npm_config_registry',
  'npm_config_proxy',
  'npm_config_https_proxy',
  'npm_config_cafile',
  'npm_config_strict_ssl',
]);

export function buildCleanInstallEnv(
  sourceEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(sourceEnv)) {
    const lower = key.toLowerCase();
    if (lower.startsWith('npm_config_')) {
      if (PRESERVED_NPM_CONFIG_KEYS.has(lower)) {
        cleaned[key] = value;
      }
      continue;
    }
    if (
      lower.startsWith('npm_lifecycle_') ||
      lower.startsWith('npm_package_') ||
      lower === 'npm_execpath' ||
      lower === 'npm_node_execpath' ||
      lower === 'npm_command' ||
      key === 'INIT_CWD'
    ) {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}

function installDependencies(
  cwd: string,
  pm: PackageManagerChoice,
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(pm, ['install'], {
      cwd,
      env: buildCleanInstallEnv(process.env),
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('close', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

export async function runCreateCli(
  argv: string[],
  io: CreateCliIo = {},
): Promise<number> {
  const stdout = io.stdout ?? ((line: string) => console.log(line));
  const stderr = io.stderr ?? ((line: string) => console.error(line));
  const cwd = io.cwd ?? process.cwd();
  const isTTY = io.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const streams = {
    input: io.stdin ?? process.stdin,
    output: io.stdoutStream ?? process.stdout,
  };

  if (argv.includes('-h') || argv.includes('--help')) {
    stdout(HELP_TEXT);
    return 0;
  }

  const yes = argv.includes('-y') || argv.includes('--yes');
  const force = argv.includes('--force');
  const installFlag = argv.includes('--install');
  const noInstallFlag = argv.includes('--no-install');

  try {
    let dir = getPositionalDir(argv);
    const templateRaw = parseFlag(argv, '--template');
    const dbRaw = parseFlag(argv, '--db');
    const storageRaw = parseFlag(argv, '--storage');
    const emailRaw = parseFlag(argv, '--email');
    const pmRaw = parseFlag(argv, '--pm');

    let template: TemplateChoice = templateRaw
      ? assertValidChoice(templateRaw, VALID_TEMPLATES, 'template')
      : 'landing';
    let db: DatabaseChoice = dbRaw
      ? assertValidChoice(dbRaw, VALID_DBS, 'database')
      : 'sqlite';
    let storage: StorageChoice = storageRaw
      ? assertValidChoice(storageRaw, VALID_STORAGES, 'storage')
      : 'local';
    let email: EmailChoice = emailRaw
      ? assertValidChoice(emailRaw, VALID_EMAILS, 'email')
      : 'console';
    let packageManager: PackageManagerChoice = pmRaw
      ? assertValidChoice(pmRaw, VALID_PMS, 'package manager')
      : detectPackageManager();

    let shouldInstall = installFlag && !noInstallFlag;

    if (!yes && isTTY) {
      stdout('\ncreate-rvcms — Next.js App Router + rvcms\n');
      if (!dir) {
        dir = await promptText({
          message: 'Project directory',
          defaultValue: 'my-rvcms-app',
          streams,
        });
      }
      if (!templateRaw) {
        template = await promptSelect({
          message: 'Starter template',
          options: TEMPLATE_OPTIONS,
          defaultValue: template,
          streams,
        });
      }
      if (!dbRaw) {
        db = await promptSelect({
          message: 'Database adapter',
          options: DATABASE_OPTIONS,
          defaultValue: db,
          streams,
        });
      }
      if (!storageRaw) {
        storage = await promptSelect({
          message: 'Storage adapter',
          options: STORAGE_OPTIONS,
          defaultValue: storage,
          streams,
        });
      }
      if (!emailRaw) {
        email = await promptSelect({
          message: 'Email adapter',
          options: EMAIL_OPTIONS,
          defaultValue: email,
          streams,
        });
      }
      if (!pmRaw) {
        packageManager = await promptSelect({
          message: 'Package manager',
          options: PACKAGE_MANAGER_OPTIONS,
          defaultValue: packageManager,
          streams,
        });
      }
      if (!installFlag && !noInstallFlag) {
        shouldInstall = await promptConfirm({
          message: `Install dependencies with ${packageManager}?`,
          defaultValue: true,
          streams,
        });
      }
    }

    const targetInput = dir ?? 'my-rvcms-app';
    const result = await scaffoldProject({
      dir: targetInput,
      cwd,
      template,
      db,
      storage,
      email,
      packageManager,
      force,
    });

    const rel = relative(cwd, result.targetDir) || '.';
    stdout(`\nCreated ${result.projectName} in ${result.targetDir}`);
    stdout(
      `Template: ${result.template} | DB: ${result.db} | Storage: ${result.storage} | Email: ${result.email}`,
    );
    stdout(`Generated ${result.filesCreated.length} file(s).`);

    if (shouldInstall) {
      stdout(`\nInstalling dependencies with ${result.packageManager}...`);
      const code = await installDependencies(
        result.targetDir,
        result.packageManager,
      );
      if (code !== 0) {
        stderr(
          `Dependency install exited with code ${code}. You can retry manually with "${result.packageManager} install".`,
        );
      }
    }

    stdout('\nNext steps:');
    if (rel !== '.') stdout(`  cd ${rel}`);
    if (!shouldInstall) stdout(`  ${result.packageManager} install`);
    stdout(`  ${result.packageManager} run cms:sync`);
    stdout(`  ${result.packageManager} run cms:seed`);
    stdout(`  ${result.packageManager} run dev`);
    stdout('\nThen open http://localhost:3000 and http://localhost:3000/admin\n');
    return 0;
  } catch (err) {
    if (err instanceof PromptCancelledError) {
      stdout('\nSetup cancelled.\n');
      return 130;
    }
    stderr(err instanceof Error ? err.message : String(err));
    return 1;
  }
}
