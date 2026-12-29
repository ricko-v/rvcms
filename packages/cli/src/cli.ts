import {
  runDbSync,
  runGenerateTypes,
  runInit,
  runSchemaCheck,
  runSeed,
} from './commands.js';

export interface CliIo {
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
  cwd?: string;
}

const HELP_TEXT = `
rvcms CLI

Usage:
  rvcms <command> [options]

Commands:
  init             Scaffold rvcms starter files in a Next.js App Router project
  generate:types   Generate TypeScript interfaces from rvcms.config.ts
  schema:check     Validate rvcms.config.ts and print schema summary
  db:sync          Initialize and synchronize database tables and indexes
  seed             Seed default roles, dynamic menus, and sample content

Options:
  --config <path>         Path to rvcms config file
  --out <path>            Output file path for generate:types (default: rvcms-types.generated.ts)
  --include-system        Include system collections in generated types
  --dir <path>            Target directory for init (default: current directory)
  --force                 Overwrite existing files in init
  --admin-email <email>   Initial admin email for seed (only when no users exist)
  --admin-password <pass> Initial admin password for seed (min 8 chars)
  -h, --help              Show this help message
`.trim();

function parseFlag(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1) return undefined;
  return argv[idx + 1];
}

export async function runCli(
  argv: string[],
  io: CliIo = {},
): Promise<number> {
  const stdout = io.stdout ?? ((line: string) => console.log(line));
  const stderr = io.stderr ?? ((line: string) => console.error(line));
  const cwd = io.cwd ?? process.cwd();

  const command = argv[0];
  if (!command || command === '-h' || command === '--help' || argv.includes('--help')) {
    stdout(HELP_TEXT);
    return 0;
  }

  const configPath = parseFlag(argv, '--config');
  const outPath = parseFlag(argv, '--out');
  const dir = parseFlag(argv, '--dir');
  const adminEmail = parseFlag(argv, '--admin-email');
  const adminPassword = parseFlag(argv, '--admin-password');
  const includeSystem = argv.includes('--include-system');
  const force = argv.includes('--force');

  try {
    switch (command) {
      case 'init': {
        const res = await runInit({ dir, cwd, force });
        stdout(`Initialized rvcms files in ${res.targetDir}`);
        if (res.created.length > 0) {
          stdout(`Created: ${res.created.join(', ')}`);
        }
        if (res.skipped.length > 0) {
          stdout(`Skipped (exists): ${res.skipped.join(', ')}`);
        }
        return 0;
      }

      case 'seed': {
        const res = await runSeed({
          configPath,
          cwd,
          adminEmail,
          adminPassword,
        });
        stdout(
          `Seeded ${res.dialect}: ${res.rolesCount} role(s), ${res.menusCreated.length} new menu(s), ${res.sampleDocsCreated} sample doc(s)${res.adminCreated ? ', 1 admin user' : ''}.`,
        );
        return 0;
      }

      case 'generate:types': {
        const result = await runGenerateTypes({
          configPath,
          outPath,
          cwd,
          includeSystemCollections: includeSystem,
        });
        stdout(`Generated TypeScript types at ${result.outPath}`);
        return 0;
      }

      case 'schema:check': {
        const summary = await runSchemaCheck({ configPath, cwd });
        stdout(`Config valid: ${summary.configPath}`);
        stdout(`Database: ${summary.dbDialect}`);
        stdout(`Storage: ${summary.storageProvider ?? 'none'}`);
        stdout(`Collections: ${summary.collections.join(', ') || '(none)'}`);
        stdout(`Globals: ${summary.globals.join(', ') || '(none)'}`);
        stdout(`Themes: ${summary.themePresets.join(', ')}`);
        return 0;
      }

      case 'db:sync': {
        const res = await runDbSync({ configPath, cwd });
        stdout(
          `Synced ${res.collectionsSynced} collection(s) and ${res.globalsSynced} global(s) on ${res.dialect}.`,
        );
        return 0;
      }

      default:
        stderr(`Unknown command: "${command}"\n\n${HELP_TEXT}`);
        return 1;
    }
  } catch (error) {
    stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
