# syntax=docker/dockerfile:1
# FeedbackHub frontend - Vite build served by nginx

# ---------- build ----------
FROM node:22-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite inlines VITE_* variables at build time
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ---------- serve ----------
FROM nginx:alpine AS serve

# nginx.conf is a template: ${API_ORIGIN} is substituted at startup (CSP connect-src).
ARG VITE_API_URL=http://localhost:8000
ENV API_ORIGIN=${VITE_API_URL} \
    NGINX_ENVSUBST_FILTER=^API_ORIGIN$
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
