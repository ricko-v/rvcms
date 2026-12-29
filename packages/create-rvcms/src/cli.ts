import { spawn } from 'node:child_process';
import { relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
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
  cwd?: string;
  isTTY?: boolean;
}

const VALID_DBS: readonly DatabaseChoice[] = ['sqlite', 'postgres'];
const VALID_STORAGES: readonly StorageChoice[] = ['local', 's3'];
const VALID_EMAILS: readonly EmailChoice[] = ['console', 'smtp'];
const VALID_TEMPLATES: readonly TemplateChoice[] = ['minimal', 'blog', 'landing'];
const VALID_PMS: readonly PackageManagerChoice[] = ['pnpm', 'npm', 'yarn', 'bun'];

const HELP_TEXT = `
create-rvcms — Scaffold a Next.js App Router app with rvcms

Usage:
  create-rvcms [project-dir] [options]

Options:
  --template <name>   Starter template: minimal | blog | landing (default: landing)
  --db <adapter>      Database adapter: sqlite | postgres (default: sqlite)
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

async function promptChoice<T extends string>(
  rl: ReturnType<typeof createInterface>,
  question: string,
  choices: readonly T[],
  defaultValue: T,
): Promise<T> {
  const answer = (
    await rl.question(`${question} (${choices.join(' / ')}) [${defaultValue}]: `)
  )
    .trim()
    .toLowerCase();
  if (!answer) return defaultValue;
  if ((choices as readonly string[]).includes(answer)) return answer as T;
  return defaultValue;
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
    const packageManager: PackageManagerChoice = pmRaw
      ? assertValidChoice(pmRaw, VALID_PMS, 'package manager')
      : detectPackageManager();

    let shouldInstall = installFlag && !noInstallFlag;

    if (!yes && isTTY) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        stdout('\nWelcome to create-rvcms!\n');
        if (!dir) {
          const dirAns = (
            await rl.question('Project directory [my-rvcms-app]: ')
          ).trim();
          dir = dirAns || 'my-rvcms-app';
        }
        if (!templateRaw) {
          template = await promptChoice(rl, 'Starter template', VALID_TEMPLATES, template);
        }
        if (!dbRaw) {
          db = await promptChoice(rl, 'Database adapter', VALID_DBS, db);
        }
        if (!storageRaw) {
          storage = await promptChoice(rl, 'Storage adapter', VALID_STORAGES, storage);
        }
        if (!emailRaw) {
          email = await promptChoice(rl, 'Email adapter', VALID_EMAILS, email);
        }
        if (!installFlag && !noInstallFlag) {
          const instAns = (
            await rl.question(`Install dependencies with ${packageManager}? (Y/n): `)
          )
            .trim()
            .toLowerCase();
          shouldInstall = instAns === '' || instAns === 'y' || instAns === 'yes';
        }
      } finally {
        rl.close();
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
    stderr(err instanceof Error ? err.message : String(err));
    return 1;
  }
}
