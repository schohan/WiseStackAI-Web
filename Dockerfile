# One image for every role and one-off command. See deploy/README.md ("Container contract").
#   docker run IMAGE                     long-running process for ROLE (web, worker or all)
#   docker run IMAGE migrate             check the database target, apply migrations and seeds, exit
#   docker run IMAGE maintenance         one maintenance pass under a database lease, exit
#   docker run IMAGE trace ID            what happened to one request or job, from the log files, exit
#   docker run IMAGE check-env [command] check the settings, exit 1 naming what is missing
FROM node:22-bookworm-slim AS base
RUN npm install --global pnpm@10.33.0
WORKDIR /app
COPY package.json pnpm-lock.yaml ./

# Build and test tools are needed only to build.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
ARG PUBLIC_BETTER_AUTH_URL
ENV PUBLIC_BETTER_AUTH_URL=$PUBLIC_BETTER_AUTH_URL
RUN test -n "$PUBLIC_BETTER_AUTH_URL" && pnpm build

# The running image gets only the packages in "dependencies": the build loads them from node_modules.
FROM base AS runtime
RUN pnpm install --frozen-lockfile --prod && pnpm store prune
# Settings come only from the environment. Uploads go to S3-compatible storage; logs go to stdout.
# LOG_DIR stays unset: files are kept only where a volume is mounted for them (deploy/compose.yaml).
ENV NODE_ENV=production ROLE=web HOST=0.0.0.0 PORT=4321 LOG_FILE_MAX_BYTES=50MB
# A new volume mounted here takes this folder's owner, so the node user can write to it.
RUN mkdir -p /var/log/wisestack && chown node:node /var/log/wisestack
COPY --from=build /app/dist ./dist
# The address built into the browser bundle. deploy/server/setup.sh reads it to know when to rebuild.
ARG PUBLIC_BETTER_AUTH_URL
LABEL wisestack.public-url=$PUBLIC_BETTER_AUTH_URL
USER node
EXPOSE 4321
ENTRYPOINT ["node", "dist/runtime/main.mjs"]
