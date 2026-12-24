# Plant server image. Targets: runner (the app, default) and tools (migrations and backups).
FROM node:26-trixie-slim AS build
WORKDIR /app
ENV BUILD_TARGET=server NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_DEVICE_GATEWAY_URL=http://localhost:4100
ENV NEXT_PUBLIC_DEVICE_GATEWAY_URL=$NEXT_PUBLIC_DEVICE_GATEWAY_URL
COPY . .
# npm install (as on Vercel); postinstall copies the fonts and OCR files.
RUN npm install --no-audit --no-fund && npm run build && node scripts/prepare-standalone.mjs

FROM build AS tools
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage /backups /work && chown node:node /data/storage /backups /work
USER node

FROM node:26-trixie-slim AS runner
WORKDIR /app
ENV NODE_ENV=production BUILD_TARGET=server HOSTNAME=0.0.0.0 PORT=3000 STORAGE_DRIVER=local STORAGE_LOCAL_DIR=/data/storage
# pg_dump, pg_restore and tar for the Backups page.
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage /backups && chown node:node /data/storage /backups
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD ["node","-e","fetch('http://127.0.0.1:3000/api/health?deep=1').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node","server.js"]
