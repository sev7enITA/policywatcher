FROM node:22-bookworm
WORKDIR /app
ENV DATABASE_URL=file:/app/demo/demo.db NEXT_TELEMETRY_DISABLED=1 ALLOW_SEEDED_PUBLIC_DATA=true
COPY package.json package-lock.json next.config.ts tsconfig.json ./
COPY scripts/prisma-active-schema.mjs scripts/database-provider.mjs scripts/hostinger-postinstall-db.mjs ./scripts/
# The engine verifies these runtime inputs against its tracked implementation manifest.
COPY scripts/engine-implementation-manifest.mjs scripts/engine-worker.ts scripts/hosted-preview-preflight.mjs scripts/hostinger-environment-gate.mjs scripts/hostinger-init-db.mjs scripts/hostinger-init-db.py scripts/hostinger-managed-build.mjs scripts/hostinger-normalize-next-config.mjs ./scripts/
COPY prisma/migrations/ ./prisma/migrations/
COPY prisma/postgresql/migrations/ ./prisma/postgresql/migrations/
COPY prisma/schema.prisma prisma/seed.ts ./prisma/
COPY data/releases/release-evidence-ledger.v1.json ./data/releases/
COPY evals/ai-model-registry.v1.json ./evals/
COPY src/ ./src/
COPY shared/ ./shared/
COPY public/ ./public/
RUN mkdir -p node_modules .next demo && touch next-env.d.ts && chown node:node node_modules .next demo next-env.d.ts
USER node
RUN npm ci --ignore-scripts \
    && node scripts/prisma-active-schema.mjs generate \
    && node scripts/engine-implementation-manifest.mjs --check \
    && node_modules/.bin/prisma db push \
    && node_modules/.bin/prisma db seed
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
