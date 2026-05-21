FROM node:20-slim
WORKDIR /app
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/relay ./services/relay
RUN corepack enable && pnpm install --no-frozen-lockfile && pnpm --filter @narrio/relay build
CMD ["node", "services/relay/dist/server.js"]
