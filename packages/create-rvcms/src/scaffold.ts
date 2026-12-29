import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { generateProjectFiles, sanitizePackageName } from './templates.js';
import type {
  PackageManagerChoice,
  ResolvedScaffoldOptions,
  ScaffoldOptions,
  ScaffoldResult,
} from './types.js';

export function detectPackageManager(
  userAgent = process.env.npm_config_user_agent ?? '',
): PackageManagerChoice {
  if (userAgent.startsWith('pnpm/')) return 'pnpm';
  if (userAgent.startsWith('yarn/')) return 'yarn';
  if (userAgent.startsWith('bun/')) return 'bun';
  return 'npm';
}

export async function scaffoldProject(
  options: ScaffoldOptions,
): Promise<ScaffoldResult> {
  const cwd = options.cwd ?? process.cwd();
  const targetDir = resolve(cwd, options.dir);
  const projectName = sanitizePackageName(
    options.projectName ?? basename(targetDir),
  );
  const force = options.force === true;

  if (existsSync(targetDir)) {
    const entries = await readdir(targetDir);
    if (entries.length > 0 && !force) {
      throw new Error(
        `Target directory "${targetDir}" is not empty. Use --force to overwrite.`,
      );
    }
  }

  const resolved: ResolvedScaffoldOptions = {
    projectName,
    targetDir,
    db: options.db ?? 'sqlite',
    storage: options.storage ?? 'local',
    email: options.email ?? 'console',
    template: options.template ?? 'landing',
    packageManager: options.packageManager ?? detectPackageManager(),
    force,
  };

  const files = generateProjectFiles(resolved);
  const filesCreated: string[] = [];

  for (const [relPath, content] of Object.entries(files)) {
    const absPath = resolve(targetDir, relPath);
    await mkdir(dirname(absPath), { recursive: true });
    await writeFile(absPath, content, 'utf8');
    filesCreated.push(relPath);
  }

  return {
    targetDir,
    projectName,
    filesCreated,
    db: resolved.db,
    storage: resolved.storage,
    email: resolved.email,
    template: resolved.template,
    packageManager: resolved.packageManager,
  };
}
