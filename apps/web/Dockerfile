FROM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY application/package.json application/
RUN npm ci --ignore-scripts --no-audit
COPY apps/api/src/money.ts apps/api/src/contracts.ts apps/api/src/
COPY apps/web/ apps/web/
ARG VITE_PRIVACY_CONTACT
ARG VITE_PRIVACY_DETAILS
RUN npm run build -w @outlay/web
FROM caddy:2-alpine
RUN cp /usr/bin/caddy /tmp/unprivileged-caddy && mv /tmp/unprivileged-caddy /usr/bin/caddy
COPY --from=build /app/apps/web/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
ENV XDG_CONFIG_HOME=/tmp/config XDG_DATA_HOME=/tmp/data
USER 10001:10001
EXPOSE 8080
CMD ["caddy","run","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"]
