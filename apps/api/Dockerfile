FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma
RUN pnpm --filter @cnweb/api... install --frozen-lockfile
COPY apps/api/tsconfig.json ./apps/api/
COPY packages/shared/puku.d.ts ./packages/shared/
COPY apps/api/src ./apps/api/src
RUN pnpm --filter @cnweb/api build

FROM base AS runtime
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/viewer ./apps/api/viewer
WORKDIR /app/apps/api

FROM runtime AS worker
COPY apps/api/nlp ./nlp
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/sudachi \
    && /opt/sudachi/bin/pip install --no-cache-dir --only-binary=:all: -r nlp/requirements.txt
ENV PYTHON_BIN=/opt/sudachi/bin/python
USER node
CMD ["node", "dist/worker.js"]

FROM runtime AS api
USER node
CMD ["node", "dist/api.js"]
