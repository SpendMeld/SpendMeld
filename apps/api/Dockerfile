FROM node:26-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts --no-audit
FROM deps AS build
COPY apps/api/ apps/api/
RUN npm run build -w @outlay/api
FROM deps AS prod
RUN npm ci --workspace=@outlay/api --omit=dev --ignore-scripts --no-audit
# Keep the existing database format and entrypoint. Drop root through Alpine's
# packaged su-exec instead of the bundled Go binary.
FROM postgres:19-alpine AS db
RUN apk upgrade --no-cache && apk add --no-cache su-exec \
    && sed -i 's/gosu postgres/su-exec postgres/g' /usr/local/bin/docker-entrypoint.sh \
    && rm -f /usr/local/bin/gosu
# Optional background worker. The main API image has no pg_dump or age tools.
FROM db AS backup
WORKDIR /app
RUN apk add --no-cache age ca-certificates libstdc++ libatomic tzdata \
    && addgroup -S -g 10001 outlay && adduser -S -D -u 10001 -G outlay outlay \
    && mkdir /backups && chown 10001:10001 /backups && chmod 0700 /backups
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
COPY --from=prod /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/package.json ./
ENV NODE_ENV=production BACKUP_DIR=/backups
USER 10001:10001
ENTRYPOINT ["node","dist/backup-worker.js"]
CMD ["serve"]
FROM node:26-alpine AS api
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=prod /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/package.json ./
COPY apps/api/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node","dist/server.js"]
