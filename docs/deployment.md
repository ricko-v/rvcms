# Deployment

## Environment Variables Reference

| Variable | Adapter / Area | Description |
| --- | --- | --- |
| `SQLITE_URL` | `@rvcms/db-sqlite` | SQLite / LibSQL URL (e.g. `file:./rvcms.db` or `libsql://...`) |
| `DATABASE_URL` | `@rvcms/db-postgres` | PostgreSQL connection string (`postgres://...`). Takes precedence over `SQLITE_URL` in `apps/web` |
| `S3_BUCKET` | `@rvcms/storage-s3` | Bucket name; activates S3/R2 storage when paired with credentials |
| `S3_REGION` | `@rvcms/storage-s3` | AWS region (default `us-east-1`; R2 uses `auto` internally) |
| `S3_ENDPOINT` | `@rvcms/storage-s3` | Custom S3-compatible endpoint (MinIO, DigitalOcean Spaces, B2) |
| `S3_ACCESS_KEY_ID` | `@rvcms/storage-s3` | Access key ID |
| `S3_SECRET_ACCESS_KEY` | `@rvcms/storage-s3` | Secret access key |
| `S3_PUBLIC_URL` | `@rvcms/storage-s3` | Public CDN base URL (e.g. `https://cdn.example.com`) |
| `R2_ACCOUNT_ID` | `@rvcms/storage-s3` | Cloudflare R2 account ID shortcut (switches to `r2StorageAdapter`) |
| `SMTP_HOST` | `@rvcms/email-smtp` | SMTP host; enables SMTP when set (otherwise falls back to console) |
| `SMTP_PORT` | `@rvcms/email-smtp` | SMTP port (default `587`; `465` enables TLS automatically) |
| `SMTP_SECURE` | `@rvcms/email-smtp` | Override TLS (`true` \| `false`) |
| `SMTP_USER` | `@rvcms/email-smtp` | SMTP username |
| `SMTP_PASS` | `@rvcms/email-smtp` | SMTP password |
| `SMTP_FROM` | `@rvcms/email-smtp` | Default sender (e.g. `"rvcms <noreply@example.com>"`) |

## Option A: Vercel + Managed PostgreSQL + Cloudflare R2

1. Provision a PostgreSQL database (Neon, Supabase, RDS, or Railway) and copy `DATABASE_URL`.
2. Create a Cloudflare R2 bucket, attach a custom domain (`S3_PUBLIC_URL`), generate R2 API tokens, and add the CORS policy from [Adapters](adapters.md#s3--r2-bucket-cors-policy-required-for-browser-presigned-uploads).
3. Configure `DATABASE_URL`, `R2_ACCOUNT_ID`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL`, and `SMTP_*` in Vercel Environment Variables.
4. Set build command to:
   ```bash
   pnpm --filter './packages/*' build && pnpm --filter @rvcms/web build
   ```
5. After the first deploy, visit `https://your-domain.com/admin` to complete the initial Admin setup wizard.

### Scheduled Publishing Cron Job

Issue an `editor` or `admin` API key in `/admin/api-keys`, then schedule a periodic `POST` request (every minute or 5 minutes) to:

```bash
curl -X POST https://your-domain.com/api/cms/publish-scheduled \
  -H "Authorization: Bearer <YOUR_RVCMS_API_KEY>"
```

Works with GitHub Actions cron, Cloudflare Workers Cron Triggers, Vercel Cron (calling a wrapper route), or system `crontab`.

## Option B: Self-Hosted Docker Compose (Ready to Run)

The repository root includes a multi-stage standalone [Dockerfile](../Dockerfile) and a complete [docker-compose.yml](../docker-compose.yml) bundling **PostgreSQL 16**, **MinIO** (with automatic `rvcms-media` bucket creation via `minio-init`), **Mailpit** (SMTP `:1025` + Web UI `:8025`), and the **`rvcms` web app** (`:3000`):

```bash
docker compose up --build -d
```

- Web storefront: `http://localhost:3000`
- Admin UI: `http://localhost:3000/admin`
- MinIO Console: `http://localhost:9001`
- Mailpit Inbox: `http://localhost:8025`

To seed default roles, dynamic menus, and sample content inside a running environment:

```bash
pnpm seed
```

## Production Checklist

- [ ] **HTTPS enabled** so session cookies are marked `Secure` (ensure reverse proxy forwards `x-forwarded-proto: https` and `x-forwarded-host`).
- [ ] **PostgreSQL + S3/R2** configured (avoid local SQLite/disk on ephemeral serverless platforms).
- [ ] **S3/R2 CORS policy** allows `PUT` from your Admin UI origin for direct presigned uploads.
- [ ] **SMTP configured** and verified via `/admin/email` (required for password resets & user invites).
- [ ] **CSRF `allowedOrigins`** explicitly set if the Admin UI is hosted behind a custom proxy origin.
- [ ] **Rate limiting** verified (`POST /auth/login` and `/auth/forgot-password` return `429` with `Retry-After`).
  - *Note:* The built-in rate limiter is in-memory per Node.js process. For multi-replica horizontal scaling, add an edge/Redis rate limiter (e.g., Cloudflare WAF or Upstash) in front of `/api/cms/auth/*`.
- [ ] **Scheduled Publishing cron** configured if you use `scheduledPublishAt`.
- [ ] **Database backups** enabled (managed Postgres snapshots or periodic `pg_dump`).
- [ ] **Rotate API keys & webhook secrets** regularly; review `/admin/activity` for unexpected events.
