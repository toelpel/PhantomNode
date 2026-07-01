# syntax=docker/dockerfile:1.6

# --- build ------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY . .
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
