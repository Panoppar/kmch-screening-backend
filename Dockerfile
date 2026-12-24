# syntax=docker/dockerfile:1
#
# kmch-screening-engine is a sibling-checkout `file:` dependency (see its own
# README), not an npm-registry package, so it has to be built inside the image
# too. The "engine-src" build context is the sibling repo on the host; see
# docker-compose.yml's `additional_contexts` for how it's wired in.
FROM node:22-alpine AS engine-build
WORKDIR /workspace/kmch-screening-engine
COPY --from=engine-src . .
RUN npm install

FROM node:22-alpine AS build
WORKDIR /workspace/kmch-screening-backend
COPY --from=engine-build /workspace/kmch-screening-engine /workspace/kmch-screening-engine
COPY package.json package-lock.json* .npmrc* ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /workspace/kmch-screening-backend
ENV NODE_ENV=production
COPY --from=engine-build /workspace/kmch-screening-engine /workspace/kmch-screening-engine
COPY package.json package-lock.json* .npmrc* ./
RUN npm install --omit=dev
COPY --from=build /workspace/kmch-screening-backend/dist ./dist
EXPOSE 8080
CMD ["node", "dist/server.js"]
