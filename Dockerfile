# Build context: this folder (the frontend repository root).
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve the built files; /api is passed to the backend.
FROM nginx:1.27-alpine
# Where /api goes: "backend" in Docker Compose; in Kubernetes the full service name (k8s/web.yaml), because nginx's own
# resolver does not use the search domains of /etc/resolv.conf.
ENV BACKEND_HOST=backend
# The nginx image puts the container's DNS server(s) into NGINX_LOCAL_RESOLVERS, used by "resolver" in nginx.conf.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# Templates in /etc/nginx/templates are filled in from the environment at start into /etc/nginx/conf.d.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
