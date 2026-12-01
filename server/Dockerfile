# syntax=docker/dockerfile:1
# check=skip=FromPlatformFlagConstDisallowed
#
# CampusGlam API server image, for Amazon ECS (Fargate).
#
# Two stages: the first ("build") installs everything and compiles the
# TypeScript; the second starts again from a clean Node image and copies in
# only what's needed to run. Compilers, linters and the build's leftovers
# stay behind in the first stage and never reach the final image.
#
# Build (from server/):  docker build -t campusglam-server .

# Node 24 LTS, pinned to an exact patch release; keep local `node -v` on
# the same 24.x line ("engines" in package.json). Debian "trixie" slim: a
# small official image without extra tools.
ARG NODE_IMAGE=node:24.22.3-trixie-slim

# ---------- Stage 1: build ----------
# linux/amd64: what Fargate runs here, even if this is built on an ARM Mac.
FROM --platform=linux/amd64 ${NODE_IMAGE} AS build
WORKDIR /app

# Dependencies first: Docker caches this step and only reruns it when the
# package files change, so rebuilding after a code change is fast.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- Stage 2: run ----------
FROM --platform=linux/amd64 ${NODE_IMAGE}
WORKDIR /app

ENV NODE_ENV=production
# The port the server listens on inside the container (the ECS "container
# port"). 8080 rather than 80 because ports below 1024 need root.
ENV PORT=8080

# Only "dependencies", not "devDependencies". ts-node and typescript are in
# "dependencies" on purpose: migrations are .ts files run through ts-node.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# The compiled app.
COPY --from=build /app/dist ./dist

# What `knex migrate:latest` needs at startup: knexfile.ts, the config it
# imports, the migrations, and tsconfig.json for ts-node. If knexfile.ts
# ever imports more files, copy them here too.
COPY tsconfig.json knexfile.ts ./
COPY src/db/knexConfig.ts ./src/db/knexConfig.ts
COPY migrations ./migrations

# Amazon's RDS certificate bundle, for DATABASE_SSL_CA_FILE=certs/rds-global-bundle.pem.
# The build fails here until server/certs/ exists (see CONTRIBUTING.md).
COPY certs ./certs

COPY docker-entrypoint.sh ./
# Strip Windows line endings in case the script was saved with them; a
# "\r" after "#!/bin/sh" would stop the container from starting.
RUN sed -i 's/\r$//' docker-entrypoint.sh

# Run as the unprivileged "node" user that the official image provides, not
# root. The app only reads files, so root-owned files are fine.
USER node

EXPOSE 8080
CMD ["sh", "./docker-entrypoint.sh"]
