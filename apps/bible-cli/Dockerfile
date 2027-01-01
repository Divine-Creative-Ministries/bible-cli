# bible-cli hosted MCP endpoint: stateless, read-only, databases baked in.
# Build:  docker build -t bible-mcp .
# Run:    docker run -p 8080:8080 bible-mcp
#
# All three stages pin the same Node release: better-sqlite3 is compiled in
# `deps` and runs in the final stage, so its ABI must match. Bump them together.

# deps: production node_modules (better-sqlite3 may compile — needs toolchain)
FROM node:22.23.4 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# workspace manifest only: npm links node_modules/@divine-creative-ministries/bible-core
# to ./packages/bible-core, whose built dist comes from the build stage
COPY packages/bible-core/package.json ./packages/bible-core/package.json
RUN npm ci --omit=dev --build-from-source
# npm leaves out an optional package that didn't build, without a word. The server should have this one
RUN node -e "new (require('better-sqlite3'))(':memory:').close()"

# build: TypeScript -> dist
FROM node:22.23.4 AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY packages ./packages
RUN npm ci
COPY src ./src
RUN npm run build

# runtime: slim image, compiled deps + dist + baked databases
FROM node:22.23.4-slim
WORKDIR /app
ENV NODE_ENV=production BIBLE_CLI_DATA=/data PORT=8080
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/packages/bible-core ./packages/bible-core
# Bake the scripture databases into the image (checksum-verified downloads
# from the pinned data release). ~285 MB — the whole point: no runtime state.
RUN node dist/cli.js db download && node dist/cli.js db download-lxx && node dist/cli.js db download-syntax
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/cli.js", "mcp", "--http"]
