import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigError, type RVCMSConfig } from '@rvcms/core';
import { createJiti } from 'jiti';

const DEFAULT_CONFIG_CANDIDATES = [
  'rvcms.config.ts',
  'src/cms/rvcms.config.ts',
  'rvcms.config.mjs',
  'rvcms.config.js',
];

function stripInlineComment(raw: string): string {
  const hashIdx = raw.indexOf('#');
  if (hashIdx === -1) return raw.trim();
  // Strip # comments only when preceded by whitespace (matches dotenv convention)
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '#' && (i === 0 || /\s/.test(raw[i - 1]!))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function parseDotEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const withoutExport = trimmed.startsWith('export ')
    ? trimmed.slice(7).trim()
    : trimmed;
  const eqIdx = withoutExport.indexOf('=');
  if (eqIdx <= 0) return null;

  const key = withoutExport.slice(0, eqIdx).trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) return null;

  const rawValue = withoutExport.slice(eqIdx + 1).trim();
  if (rawValue.length >= 2 && rawValue.startsWith('"')) {
    const endQuote = rawValue.indexOf('"', 1);
    if (endQuote > 0) {
      const inner = rawValue
        .slice(1, endQuote)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
      return [key, inner];
    }
  }
  if (rawValue.length >= 2 && rawValue.startsWith("'")) {
    const endQuote = rawValue.indexOf("'", 1);
    if (endQuote > 0) {
      return [key, rawValue.slice(1, endQuote)];
    }
  }
  return [key, stripInlineComment(rawValue)];
}

/**
 * Loads `.env.local` and `.env` from `cwd` into `targetEnv` without overriding
 * already-defined variables (precedence: shell env > `.env.local` > `.env`).
 */
export function loadDotEnvFiles(
  cwd = process.cwd(),
  targetEnv: NodeJS.ProcessEnv = process.env,
): string[] {
  const loaded: string[] = [];
  for (const filename of ['.env.local', '.env']) {
    const filePath = resolve(cwd, filename);
    if (!existsSync(filePath)) continue;
    const content = readFileSync(filePath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const parsed = parseDotEnvLine(line);
      if (!parsed) continue;
      const [key, value] = parsed;
      if (targetEnv[key] === undefined) {
        targetEnv[key] = value;
      }
    }
    loaded.push(filePath);
  }
  return loaded;
}

function isRVCMSConfig(value: unknown): value is RVCMSConfig {
  return typeof value === 'object' && value !== null && 'db' in value;
}

export function resolveConfigPath(
  configPath?: string,
  cwd = process.cwd(),
): string {
  if (configPath) {
    const abs = resolve(cwd, configPath);
    if (!existsSync(abs)) {
      throw new ConfigError(`Config file not found: ${abs}`);
    }
    return abs;
  }

  for (const candidate of DEFAULT_CONFIG_CANDIDATES) {
    const abs = resolve(cwd, candidate);
    if (existsSync(abs)) {
      return abs;
    }
  }

  throw new ConfigError(
    `Could not locate rvcms config file in ${cwd}. Pass --config <path>.`,
  );
}

export async function loadRVCMSConfig(
  configPath?: string,
  cwd = process.cwd(),
): Promise<{ config: RVCMSConfig; configPath: string }> {
  loadDotEnvFiles(cwd);
  const absPath = resolveConfigPath(configPath, cwd);
  const jiti = createJiti(import.meta.url, { interopDefault: true });
  const mod = (await jiti.import(absPath)) as Record<string, unknown>;

  const candidates = [
    mod.default,
    mod.config,
    mod.buildConfig,
    mod.createConfig,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'function') {
      const produced = await (candidate as () => unknown)();
      if (isRVCMSConfig(produced)) {
        return { config: produced, configPath: absPath };
      }
    } else if (isRVCMSConfig(candidate)) {
      return { config: candidate, configPath: absPath };
    }
  }

  throw new ConfigError(
    `Config file "${absPath}" must export an RVCMSConfig or a buildConfig()/createConfig() factory.`,
  );
}
