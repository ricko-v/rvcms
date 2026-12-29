import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryDatabaseAdapter } from '../src/index.js';
import { runDatabaseAdapterContractTests } from '../src/testing/index.js';

runDatabaseAdapterContractTests(
  { describe, it, beforeEach, afterEach, expect },
  'MemoryDatabaseAdapter',
  async () => ({
    adapter: new MemoryDatabaseAdapter(),
  }),
);
