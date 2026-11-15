FROM node:22.21.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps apps
RUN npm ci
RUN npm run build --workspace=@auto1/web

FROM node:22.21.1-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]
