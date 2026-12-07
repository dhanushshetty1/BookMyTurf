# TurfArena API image. Build from the server folder:
#   docker build -t turfarena-api server
# On start it applies pending database migrations, then runs the API and its background workers.
# All settings come from environment variables (see .env.example); none are baked into the image.

FROM node:22-bookworm-slim AS base
# Prisma's query engine needs OpenSSL; ca-certificates for HTTPS calls (Razorpay, Resend, S3, Expo).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate && npm cache clean --force

FROM base
ENV NODE_ENV=production \
    PORT=5000
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
# Uploads pass through uploads/.tmp on the way to S3 (checked and resized there first).
RUN mkdir -p uploads/.tmp && chown -R node:node uploads
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# exec: node becomes the main process and receives SIGTERM, so shutdown is graceful.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node src/server.js"]
