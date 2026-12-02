# ---- Build stage ----
FROM node:22-alpine AS builder
WORKDIR /app

# Copy ALL workspace package.json files so npm can resolve the full workspace
# graph and hoist root devDependencies (typescript, vitest, etc.) to
# node_modules/.bin before we run `tsc`.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/monolith/package.json ./packages/monolith/

# Full monorepo install — puts tsc in root node_modules/.bin
RUN npm ci

COPY packages/monolith ./packages/monolith

RUN npm run build --workspace=packages/monolith

# ---- Runtime stage ----
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/package-lock.json ./
COPY --from=builder /app/packages/core/package.json ./packages/core/
COPY --from=builder /app/packages/monolith/package.json ./packages/monolith/
COPY --from=builder /app/packages/monolith/dist ./packages/monolith/dist

# Install only production deps (skips devDependencies like tsc/tsx)
RUN npm ci --omit=dev

EXPOSE 3000
CMD ["node", "packages/monolith/dist/server.js"]
