import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigError, type RVCMSConfig } from '@rvcms/core';
import { createJiti } from 'jiti';

const DEFAULT_CONFIG_CANDIDATES = [
  'rvcms.config.ts',
  'src/cms/rvcms.config.ts',
  'rvcms.config.mjs',
  'rvcms.config.js',
];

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
