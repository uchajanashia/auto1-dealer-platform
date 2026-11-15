FROM node:22.21.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps apps
RUN npm ci
RUN npm run build --workspace=@auto1/admin

FROM nginx:1.28.0-alpine
COPY --from=build /app/apps/admin/dist /usr/share/nginx/html
COPY infra/proxy/admin.conf /etc/nginx/conf.d/default.conf
