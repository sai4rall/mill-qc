# Build context: this folder (the frontend repository root).
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve the built files; /api is passed to the backend.
FROM nginx:1.27-alpine
# Where /api goes (scheme, host, port; no path): "backend" in Docker Compose; in Kubernetes it comes from the ConfigMap
# web-config (k8s/web.yaml) with the full service name, because nginx's own resolver does not use the search domains
# of /etc/resolv.conf.
ENV BACKEND_URL=http://backend:3002
# The nginx image puts the container's DNS server(s) into NGINX_LOCAL_RESOLVERS, used by "resolver" in nginx.conf.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# Templates in /etc/nginx/templates are filled in from the environment at start into /etc/nginx/conf.d.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
