# syntax=docker/dockerfile:1
# Build JavaScript on the builder's CPU; install runtime packages for the target CPU.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=proxy_ca <<'SH'
set -eu
if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi
NODE_USE_ENV_PROXY=1 npm ci --strict-ssl=true
SH
COPY . .
RUN <<'SH'
set -eu
BETTER_AUTH_SECRET="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')" BETTER_AUTH_URL=http://localhost:3000 npm run build
mkdir -p /bundle/scripts
cp -a .next package.json next.config.mjs drizzle /bundle/
cp scripts/migrate.mjs scripts/recover-account.mjs /bundle/scripts/
SH

FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS runtime-deps
WORKDIR /app
ARG TARGETARCH
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=proxy_ca <<'SH'
set -eu
if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi
case "$TARGETARCH" in amd64) npm_arch=x64 ;; arm64) npm_arch=arm64 ;; *) echo "Unsupported target architecture" >&2; exit 1 ;; esac
NODE_USE_ENV_PROXY=1 npm ci --omit=dev --omit=peer --cpu="$npm_arch" --os=linux --libc=glibc --strict-ssl=true
SH
COPY --from=build /bundle/ ./

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# One assembled copy avoids repeatedly snapshotting node_modules on VFS builders.
COPY --from=runtime-deps --chown=node:node /app/ ./
USER node
EXPOSE 3000
CMD ["sh", "-c", "npm run db:migrate && npm run start"]
