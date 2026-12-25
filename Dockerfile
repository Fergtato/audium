# Audium in one small container: docker build -t audium . && docker run -p 30268:8080 -e NAVIDROME_URL=http://<navidrome>:4533 audium
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1-alpine
ENV NAVIDROME_URL=http://navidrome:4533
COPY deploy/templates /etc/nginx/templates
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
