# syntax=docker/dockerfile:1.6

# --- build ------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY . .

# Cloud save sync Worker URL — Vite inlines VITE_* env into the static bundle at
# build time. Supplied by the CI build-arg from the GitHub repo Variable
# VITE_CLOUD_SYNC_URL (see .github/workflows/build-image.yml). Empty by default,
# which leaves cloud sync disabled (the Node Transfer UI hides itself).
ARG VITE_CLOUD_SYNC_URL=""
ENV VITE_CLOUD_SYNC_URL=$VITE_CLOUD_SYNC_URL

RUN npm run build

# --- runner -----------------------------------------------------------------
FROM nginx:1.27-alpine AS runner

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# Run nginx as non-root
RUN addgroup -g 1001 -S webapp \
 && adduser -S webapp -u 1001 -G webapp \
 && chown -R webapp:webapp /usr/share/nginx/html /var/cache/nginx /var/log/nginx /etc/nginx/conf.d \
 && touch /var/run/nginx.pid \
 && chown webapp:webapp /var/run/nginx.pid \
 && apk add --no-cache curl

USER webapp
EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl --fail --silent http://localhost/health > /dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
