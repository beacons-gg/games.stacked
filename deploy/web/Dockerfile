# STACKED web build, served by Caddy.
#
#   docker compose -f deploy/web/compose.yaml up -d --build
#
# The Beacon settings are baked into the JavaScript at build time (EXPO_PUBLIC_*),
# so they are build args under the names the app reads, not runtime env. Change
# them and rebuild. compose.yaml gives the defaults; the release workflow builds
# this image for every v* tag with the production EAS environment's values
# (scripts/release/web-build-args.mjs) and pushes it to GHCR (doc/releasing.md).

# ── 1. Build the static web app ────────────────────────────────────────────
FROM node:24-bookworm-slim AS build
WORKDIR /app

# Dependencies first, before any setting: a release (a new tag) reuses this layer.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

ARG EXPO_PUBLIC_BEACON_SERVERS
ARG EXPO_PUBLIC_STACKED_TRUSTED_MINTERS
ARG EXPO_PUBLIC_STACKED_CHALLENGE_HOST
ARG EXPO_PUBLIC_STACKED_BLOCKED_DIDS
ARG EXPO_PUBLIC_STACKED_MAP_STYLE
# The release (v1.0.3), shown in Home's version line.
ARG EXPO_PUBLIC_RELEASE_TAG
# Only for trying the image against a local Beacon server: LOCAL_SERVER_OK=1.
ARG LOCAL_SERVER_OK

# A public build must point at a public HTTPS server (the same check as store builds and
# updates: scripts/shipping-servers.js), and trust an operator.
COPY scripts/shipping-servers.js scripts/
RUN [ "$LOCAL_SERVER_OK" = 1 ] || node -e " \
      const p = require('./scripts/shipping-servers').shippingServersProblem(process.env.EXPO_PUBLIC_BEACON_SERVERS); \
      if (p) { console.error('EXPO_PUBLIC_BEACON_SERVERS: ' + p); process.exit(1); }"; \
    [ -n "$EXPO_PUBLIC_STACKED_TRUSTED_MINTERS" ] || { echo "EXPO_PUBLIC_STACKED_TRUSTED_MINTERS is empty: the app would trust no rewards" >&2; exit 1; }

COPY . .
ENV CI=1 \
    EXPO_NO_TELEMETRY=1
RUN npx expo export --platform web --output-dir dist --clear

# ── 2. Serve it ────────────────────────────────────────────────────────────
FROM caddy:2.10.2-alpine
COPY deploy/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
COPY deploy/web/landing /srv/landing
EXPOSE 80 443
