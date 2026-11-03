FROM node:26.13.0-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9 AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/domain/package.json packages/domain/package.json
RUN npm ci
COPY packages ./packages
COPY apps/web ./apps/web
RUN npm run build -w @avaz/web
FROM caddy:2.11.7-alpine@sha256:e70b164da81ef698b3ad19af799ea6086ce6d9e48ed4079eb9fe26f6fbf14ee5
RUN setcap -r /usr/bin/caddy
COPY --from=web /app/apps/web/dist /srv
COPY infra/edge/Caddyfile /etc/caddy/Caddyfile
USER 1000:1000
EXPOSE 8080 8443

