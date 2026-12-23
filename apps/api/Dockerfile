FROM node:26-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY application/package.json application/
RUN npm ci --ignore-scripts --no-audit
FROM deps AS build
COPY apps/api/ apps/api/
RUN npm run build -w @outlay/api
FROM deps AS prod
RUN npm ci --workspace=@outlay/api --omit=dev --ignore-scripts --no-audit
# Optional background worker. The main API image has no pg_dump or age tools.
FROM postgres:19-alpine AS backup
WORKDIR /app
RUN apk add --no-cache age ca-certificates libstdc++ tzdata \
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
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=prod /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/package.json ./
COPY apps/api/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node","dist/server.js"]
