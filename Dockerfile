# Build context: this folder (the frontend repository root).
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Filled in by the Jenkinsfile: shown in the menu, served as /version.json and in every access-log line.
ARG APP_VERSION=
ARG APP_BUILD=
ARG APP_COMMIT=
ARG APP_IMAGE=
RUN APP_VERSION="$APP_VERSION" APP_BUILD="$APP_BUILD" APP_COMMIT="$APP_COMMIT" APP_IMAGE="$APP_IMAGE" npm run build

# Serve the built files; /api is passed to the backend.
FROM nginx:1.27-alpine
ARG APP_VERSION=
ARG APP_COMMIT=
LABEL org.opencontainers.image.title="qc-ui" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${APP_COMMIT}" \
      org.opencontainers.image.source="https://github.com/sai4rall/mill-qc"
# Where /api goes (scheme, host, port; no path): "backend" in Docker Compose; in Kubernetes it comes from the ConfigMap
# qc-ui-config (k8s/web.yaml) with the full service name, because nginx's own resolver does not use the search domains
# of /etc/resolv.conf.
ENV BACKEND_URL=http://backend:3002
# The nginx image puts the container's DNS server(s) into NGINX_LOCAL_RESOLVERS, used by "resolver" in nginx.conf.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# For the access log (service.version). The version as built (package.json's when not passed in) is in version.json.
ENV APP_VERSION=${APP_VERSION}
# Access-log files (nginx.conf); in Kubernetes a folder on the node's disk is mounted here. Workers run as "nginx".
RUN mkdir -p /var/log/qc && chown nginx:nginx /var/log/qc
# Templates in /etc/nginx/templates are filled in from the environment at start into /etc/nginx/conf.d.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
