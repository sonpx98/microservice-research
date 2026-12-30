# Build context = repo root (see compose.yml).
FROM node:24-slim AS builder
WORKDIR /repo
# Optional company root certificate, see certs/.gitignore. Node only warns when the file is missing.
COPY apps/english/certs/ /certs/
ENV NODE_EXTRA_CA_CERTS=/certs/gateway-ca.crt COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc .pnpmrc ./
COPY apps/english/package.json apps/english/
COPY packages/theme packages/theme
RUN pnpm install --frozen-lockfile --filter english...
COPY apps/english apps/english
RUN pnpm --filter english build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=5007 HOSTNAME=0.0.0.0 DATA_DIR=/data NEXT_TELEMETRY_DISABLED=1
COPY --from=builder /repo/apps/english/.next/standalone ./
COPY --from=builder /repo/apps/english/.next/static apps/english/.next/static
EXPOSE 5007
CMD ["node", "apps/english/server.js"]
