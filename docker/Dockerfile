ARG NODE_IMAGE=node:22.15.0-bookworm-slim
ARG NGINX_IMAGE=nginx:1.27.5-alpine

FROM ${NODE_IMAGE} AS deps
WORKDIR /workspace
ENV HUSKY=0
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
ENV NX_DAEMON=false NX_NO_CLOUD=true NODE_ENV=production
COPY . .
RUN npx nx run-many -t build -p api web factory runner mcp --skip-nx-cache

FROM deps AS migrate
COPY drizzle.config.ts ./
COPY libs/server/database/migrations ./libs/server/database/migrations
USER node
CMD ["npx", "drizzle-kit", "migrate"]

FROM deps AS factory-migrate
WORKDIR /workspace
COPY apps/factory/drizzle.config.ts ./apps/factory/drizzle.config.ts
COPY apps/factory/migrations ./apps/factory/migrations
COPY apps/factory/src/app/database/schema ./apps/factory/src/app/database/schema
USER node
CMD ["npx", "drizzle-kit", "migrate", "--config=apps/factory/drizzle.config.ts"]

FROM ${NODE_IMAGE} AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /workspace/dist/apps/api/package.json /workspace/dist/apps/api/package-lock.json ./
# The pruned lock file Nx generates can miss transitive entries, so npm ci rejects it.
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /workspace/dist/apps/api ./
# Named volumes copy this ownership on first use; the token file must stay 0600 for uid 1000.
RUN mkdir -p /run/api-token /run/factory-api-token /data && chown node:node /run/api-token /run/factory-api-token /data && chmod 700 /run/api-token /run/factory-api-token
USER node
CMD ["node", "main.js"]

FROM ${NODE_IMAGE} AS factory
WORKDIR /app
ENV NODE_ENV=production FACTORY_WORK_DIR=/work
# git clones and checks the repositories; the checks need whatever toolchain the project uses.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /workspace/dist/apps/factory/package.json /workspace/dist/apps/factory/package-lock.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /workspace/dist/apps/factory ./
RUN mkdir -p /run/factory-token /work /run/runner /run/factory-api-token && chown node:node /run/factory-token /work /run/runner /run/factory-api-token && chmod 700 /run/factory-token /run/runner /run/factory-api-token
USER node
CMD ["node", "main.js"]

# Runs repository and agent code. It holds no token, database URL, or factory file; the factory reaches it over a socket.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production RUNNER_WORK_ROOT=/work
# Codex 0.46.0 is the last line that accepts the chat wire API; newer ones only speak the responses API.
ARG CLAUDE_CODE_VERSION=2.1.353
ARG CODEX_VERSION=0.46.0
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g --no-audit --no-fund @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION} \
  && npm cache clean --force
COPY --from=build /workspace/dist/apps/runner/main.js ./main.js
COPY --from=build /workspace/dist/apps/mcp/main.js /opt/mcp/main.js
RUN mkdir -p /work /run/runner && chown node:node /work /run/runner && chmod 700 /run/runner
USER node
CMD ["node", "main.js"]

FROM ${NGINX_IMAGE} AS web
COPY docker/web/nginx.conf.template /etc/caa/nginx.conf.template
COPY docker/web/entrypoint.sh /usr/local/bin/caa-web-entrypoint
COPY --from=build /workspace/dist/apps/web /usr/share/nginx/html
# Same uid as the api user, so nginx can read the 0600 token file.
RUN chmod 755 /usr/local/bin/caa-web-entrypoint \
  && mkdir -p /run/api-token /run/factory-token && chown 1000:1000 /run/api-token /run/factory-token && chmod 700 /run/api-token /run/factory-token
USER 1000:1000
ENTRYPOINT ["/usr/local/bin/caa-web-entrypoint"]
