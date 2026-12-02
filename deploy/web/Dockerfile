# STACKED web build, served by Caddy.
#
#   docker compose -f deploy/web/compose.yaml up -d --build
#
# The Beacon settings are baked into the JavaScript at build time (EXPO_PUBLIC_*),
# so they are build args, not runtime env. Change them and rebuild. The release
# workflow builds this image for every v* tag with the production EAS
# environment's values (scripts/release/web-build-args.mjs) and pushes it to
# GHCR (doc/releasing.md).

# ── 1. Build the static web app ────────────────────────────────────────────
FROM node:24-bookworm-slim AS build
WORKDIR /app

ARG BEACON_SERVERS=https://vnbm.beacons.gg
ARG TRUSTED_MINTERS=did:key:z6MkhQcnap5nvYkmbhmgN23HBHS4krxMaDNduuk25sgR75VD
ARG CHALLENGE_HOST=
ARG BLOCKED_DIDS=
ARG MAP_STYLE=
# The release (v1.0.3), shown in Home's version line.
ARG RELEASE_TAG=
# Only for trying the image against a local Beacon server: LOCAL_SERVER_OK=1.
ARG LOCAL_SERVER_OK=

# A public build must point at a public HTTPS server, and trust an operator.
RUN [ "$LOCAL_SERVER_OK" = 1 ] || case "$BEACON_SERVERS" in ""|*localhost*|*127.0.0.1*|http://*) \
      echo "BEACON_SERVERS must be your public https:// Beacon server(s), got '$BEACON_SERVERS'" >&2; exit 1;; esac; \
    [ -n "$TRUSTED_MINTERS" ] || { echo "TRUSTED_MINTERS is empty: the app would trust no rewards" >&2; exit 1; }

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
ENV CI=1 \
    EXPO_NO_TELEMETRY=1 \
    EXPO_PUBLIC_BEACON_SERVERS=$BEACON_SERVERS \
    EXPO_PUBLIC_STACKED_TRUSTED_MINTERS=$TRUSTED_MINTERS \
    EXPO_PUBLIC_STACKED_CHALLENGE_HOST=$CHALLENGE_HOST \
    EXPO_PUBLIC_STACKED_BLOCKED_DIDS=$BLOCKED_DIDS \
    EXPO_PUBLIC_STACKED_MAP_STYLE=$MAP_STYLE \
    EXPO_PUBLIC_RELEASE_TAG=$RELEASE_TAG
RUN npx expo export --platform web --output-dir dist --clear

# ── 2. Serve it ────────────────────────────────────────────────────────────
FROM caddy:2.10.2-alpine
COPY deploy/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80 443
