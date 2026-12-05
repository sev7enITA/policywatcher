FROM node:22-bookworm
WORKDIR /app
ENV DATABASE_URL=file:./demo.db NEXT_TELEMETRY_DISABLED=1 ALLOW_SEEDED_PUBLIC_DATA=true
COPY --chown=node:node . .
RUN chown node:node /app
USER node
RUN npm ci && touch prisma/demo.db && npx --no-install prisma db push && npx --no-install prisma db seed
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
