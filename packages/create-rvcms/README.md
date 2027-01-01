# create-rvcms

Create a new Next.js App Router project pre-configured with **rvcms** — zero dependencies, interactive arrow-key selector wizard, and the production-ready `landing` starter.

## Usage

```bash
pnpm create rvcms my-app
# or
npx create-rvcms my-app
```

## Non-Interactive Flags

```bash
pnpm create rvcms my-app \
  --template landing \
  --db sqlite \
  --storage local \
  --email console \
  --yes
```

| Option | Values | Default |
| --- | --- | --- |
| `--template <name>` | `landing` | `landing` |
| `--db <adapter>` | `sqlite`, `postgres`, `mysql` | `sqlite` |
| `--storage <adapter>` | `local`, `s3` | `local` |
| `--email <adapter>` | `console`, `smtp` | `console` |
| `--pm <manager>` | `pnpm`, `npm`, `yarn`, `bun` | auto-detected |
| `--install` / `--no-install` | boolean | prompt (or `false` with `-y`) |
| `-y, --yes` | skip prompts and use defaults/flags | `false` |
| `--force` | allow scaffolding into a non-empty directory | `false` |

## Documentation & License

- Full documentation: https://ricko-v.github.io/rvcms/
- Repository: https://github.com/ricko-v/rvcms
- License: MIT
