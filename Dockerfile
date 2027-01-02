# syntax=docker/dockerfile:1
#
# kmch-screening-engine comes from a pinned git tag on GitHub
# (package.json: github:Panoppar/kmch-screening-engine#vX.Y.Z); npm fetches and
# builds it, so nothing else needs to be checked out next to this repo.
FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache git
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache git
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev && apk del git
COPY --from=build /app/dist ./dist
EXPOSE 8080
CMD ["node", "dist/server.js"]
