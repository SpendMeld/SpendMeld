FROM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts --no-audit
COPY apps/api/src/money.ts apps/api/src/contracts.ts apps/api/src/
COPY apps/web/ apps/web/
ARG VITE_PRIVACY_CONTACT
ARG VITE_PRIVACY_DETAILS
RUN npm run build -w @outlay/web
FROM alpine:3
RUN apk upgrade --no-cache && apk add --no-cache nginx
COPY --from=build /app/apps/web/dist /srv
COPY deploy/nginx.conf /etc/nginx/nginx.conf
USER 10001:10001
EXPOSE 8080
CMD ["nginx","-g","daemon off;"]
