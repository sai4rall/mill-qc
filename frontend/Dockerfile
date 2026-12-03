# Build context: the repository root (the app imports ../design-system).
FROM node:22-slim AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci
COPY design-system ./design-system
COPY frontend ./frontend
RUN cd frontend && npm run build

# Serve the built files; /api is passed to the backend container.
FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
