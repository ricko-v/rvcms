# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@12.15.0 --activate

# 1. Install dependencies
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/db-sqlite/package.json ./packages/db-sqlite/
COPY packages/db-postgres/package.json ./packages/db-postgres/
COPY packages/storage-local/package.json ./packages/storage-local/
COPY packages/storage-s3/package.json ./packages/storage-s3/
COPY packages/email-smtp/package.json ./packages/email-smtp/
COPY packages/next/package.json ./packages/next/
COPY packages/client/package.json ./packages/client/
COPY packages/cli/package.json ./packages/cli/
COPY packages/create-rvcms/package.json ./packages/create-rvcms/
COPY apps/web/package.json ./apps/web/
COPY apps/docs/package.json ./apps/docs/
RUN pnpm install --frozen-lockfile

# 2. Build packages and standalone Next.js app
FROM base AS builder
WORKDIR /app
COPY --from=deps /app ./
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter './packages/*' build && pnpm --filter @rvcms/web build

# 3. Production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
RUN mkdir -p /app/apps/web/uploads && chown -R nextjs:nodejs /app/apps/web/uploads

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/cms/health >/dev/null || exit 1

CMD ["node", "apps/web/server.js"]
