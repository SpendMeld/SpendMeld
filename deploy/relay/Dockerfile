FROM node:26-alpine
WORKDIR /srv
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@outlay/api --omit=dev --ignore-scripts --no-audit && npm cache clean --force
COPY deploy/relay/server.mjs ./
ENV NODE_ENV=production RELAY_BIND=0.0.0.0
USER node
CMD ["node","server.mjs"]
