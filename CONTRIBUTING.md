# Contributing to rvcms

Thank you for helping improve `rvcms`!

## Development Setup

```bash
pnpm install
pnpm --filter './packages/*' build
pnpm test
pnpm --filter @rvcms/web dev
```

## Architecture Rules

1. **Database-agnostic core**: All queries, RBAC rules, soft deletes, revisions, localization, and dynamic menus must work identically on `MemoryDatabaseAdapter`, `@rvcms/db-sqlite`, and `@rvcms/db-postgres`.
2. **Client bundle purity**: Files inside `packages/next/src/admin/*` must **only** use `import type` from `@rvcms/core` and must never import `node:*` modules or server packages at runtime.
3. **Contract test compliance**: Any new `DatabaseAdapter` or `StorageAdapter` must pass `runDatabaseAdapterContractTests` or `runStorageAdapterContractTests` from `@rvcms/core/testing`.
4. **Ant Design v6 compatibility**: Avoid deprecated AntD v5 props (`Alert` uses `title`, `Select` uses `suffix`, `Divider` uses `orientation`, `Drawer` uses `size`).

## Verification Checklist Before Opening a PR

```bash
pnpm --filter './packages/*' build
grep -E "@rvcms/core|node:crypto|node:util|promisify|nodemailer" packages/next/dist/admin/index.js || echo "CLEAN_ADMIN_BUNDLE"
pnpm --filter @rvcms/web build
pnpm typecheck
pnpm test
```

## Reporting Issues

Include your Node.js version, pnpm version, active database/storage/email adapters, and reproduction steps when filing a bug report.
