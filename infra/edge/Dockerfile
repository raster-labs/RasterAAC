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
FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
RUN apk upgrade --no-cache && setcap -r /usr/bin/caddy
COPY --from=web /app/apps/web/dist /srv
COPY infra/edge/Caddyfile /etc/caddy/Caddyfile
COPY infra/edge/Caddyfile.acme /etc/caddy/Caddyfile.acme
COPY infra/edge/Caddyfile.internal /etc/caddy/Caddyfile.internal
COPY infra/edge/Caddyfile.provided /etc/caddy/Caddyfile.provided
COPY infra/edge/Caddyfile.proxy /etc/caddy/Caddyfile.proxy
COPY --chmod=0555 infra/edge/edge-entrypoint.sh /opt/avaz/edge-entrypoint.sh
USER 1000:1000
EXPOSE 8080 8443
ENTRYPOINT ["/opt/avaz/edge-entrypoint.sh"]
CMD []

