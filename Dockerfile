# Audium in one container: docker build -t audium . && docker run -p 30268:8080 -v audium:/data -e NAVIDROME_URL=http://<navidrome>:4533 audium
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY vendor vendor
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1-alpine
RUN apk add --no-cache nodejs
ENV NAVIDROME_URL=http://navidrome:4533 API_URL=http://127.0.0.1:8090 HOST=127.0.0.1 DATA_DIR=/data NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY deploy/templates /etc/nginx/templates
COPY deploy/start-server.sh /docker-entrypoint.d/90-audium-server.sh
COPY --from=build /src/dist /usr/share/nginx/html
COPY --from=build /src/dist-server /app
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
