FROM node:22-bookworm
WORKDIR /app
ENV DATABASE_URL=file:./demo.db NEXT_TELEMETRY_DISABLED=1 ALLOW_SEEDED_PUBLIC_DATA=true
COPY --chown=node:node package.json package-lock.json next.config.ts tsconfig.json ./
COPY --chown=node:node scripts/prisma-active-schema.mjs scripts/database-provider.mjs scripts/hostinger-postinstall-db.mjs ./scripts/
# The engine verifies these runtime inputs against its tracked implementation manifest.
COPY --chown=node:node scripts/engine-implementation-manifest.mjs scripts/engine-worker.ts scripts/hosted-preview-preflight.mjs scripts/hostinger-environment-gate.mjs scripts/hostinger-init-db.mjs scripts/hostinger-init-db.py scripts/hostinger-managed-build.mjs scripts/hostinger-normalize-next-config.mjs ./scripts/
COPY --chown=node:node prisma/migrations/ ./prisma/migrations/
COPY --chown=node:node prisma/postgresql/migrations/ ./prisma/postgresql/migrations/
COPY --chown=node:node prisma/schema.prisma prisma/seed.ts ./prisma/
COPY --chown=node:node data/releases/release-evidence-ledger.v1.json ./data/releases/
COPY --chown=node:node evals/ai-model-registry.v1.json ./evals/
COPY --chown=node:node src/ ./src/
COPY --chown=node:node shared/ ./shared/
COPY --chown=node:node public/ ./public/
RUN chown node:node /app
USER node
RUN npm ci && node scripts/engine-implementation-manifest.mjs --check && touch prisma/demo.db && npx --no-install prisma db push && npx --no-install prisma db seed
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
