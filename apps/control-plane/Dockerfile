FROM node:22-bookworm-slim AS dependencies
RUN npm install --global pnpm@10.33.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/control-plane/package.json apps/control-plane/
RUN pnpm install --frozen-lockfile

FROM dependencies AS build
COPY . .
ARG PUBLIC_BETTER_AUTH_URL
ENV PUBLIC_BETTER_AUTH_URL=$PUBLIC_BETTER_AUTH_URL
RUN test -n "$PUBLIC_BETTER_AUTH_URL" && pnpm build

FROM build AS bootstrap
ENV NODE_ENV=production
USER node
CMD ["bash", "deploy/vps/bootstrap.sh"]

FROM dependencies AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 FILE_STORAGE_LOCAL_PATH=/app/data/uploads
COPY --from=build /app/apps/control-plane/dist ./apps/control-plane/dist
COPY deploy/vps/maintenance.mjs ./deploy/vps/
RUN mkdir -p /app/data/uploads && chown node:node /app/data/uploads
USER node
EXPOSE 4321
CMD ["node", "apps/control-plane/dist/server/entry.mjs"]
