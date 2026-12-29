import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStorageAdapterContractTests } from '@rvcms/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localStorageAdapter } from '../src/index.js';

runStorageAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'LocalStorageAdapter',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rvcms-local-storage-'));
    return {
      adapter: localStorageAdapter({ directory: dir }),
      cleanup: () => rm(dir, { recursive: true, force: true }),
    };
  },
);

describe('LocalStorageAdapter specific behavior', () => {
  it('formats URLs with custom publicUrlBase and encodes segments', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rvcms-local-url-'));
    try {
      const adapter = localStorageAdapter({
        directory: dir,
        publicUrlBase: 'https://assets.example.com/uploads///',
      });
      const url = await adapter.getUrl('2026/12/my photo (1).png');
      expect(url).toBe(
        'https://assets.example.com/uploads/2026/12/my%20photo%20(1).png',
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
