# @rvcms/cli

Command-line interface for **rvcms**: project scaffolding, schema validation, TypeScript codegen, database sync, and seeding.

## Installation

```bash
pnpm add -D @rvcms/cli
```

Or run directly with `npx` / `pnpm dlx`:

```bash
pnpm dlx @rvcms/cli --help
```

## Commands

- `rvcms init` — Scaffold starter Next.js App Router integration files
- `rvcms schema:check` — Validate `rvcms.config.ts` and print schema summary
- `rvcms generate:types` — Generate TypeScript interfaces for collections & globals
- `rvcms db:sync` — Initialize and synchronize database tables and indexes
- `rvcms seed` — Seed default roles, dynamic menus, and sample content

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
