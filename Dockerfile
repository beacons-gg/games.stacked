# STACKED's web build (stacked.beacons.gg), served by nginx. The release workflow builds it for
# every v* tag and pushes it to GHCR as :latest and :<version> (doc/releasing.md).
#
#   node scripts/release/web-env.mjs production > /tmp/stacked-web.env
#   docker build --secret id=web_env,src=/tmp/stacked-web.env -t stacked-web .
#   docker run -p 8080:8080 stacked-web
#
# The settings (EXPO_PUBLIC_*, which the bundle bakes in) come as a BuildKit secret, a shell file
# sourced before the export, so they stay out of the image's layers.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN --mount=type=secret,id=web_env,required=true \
    . /run/secrets/web_env && \
    node -e "const p = require('./scripts/shipping-servers').shippingServersProblem(process.env.EXPO_PUBLIC_BEACON_SERVERS); if (p) { console.error('EXPO_PUBLIC_BEACON_SERVERS: ' + p); process.exit(1); }" && \
    npx expo export --platform web --clear

FROM nginxinc/nginx-unprivileged:1.27.5-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
