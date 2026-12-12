# One image for every role and one-off command. See deploy/README.md ("Container contract").
#   docker run IMAGE                     long-running process for ROLE (web, worker or all)
#   docker run IMAGE migrate             check the database target, apply migrations and seeds, exit
#   docker run IMAGE maintenance         one maintenance pass under a database lease, exit
#   docker run IMAGE check-env [command] check the settings, exit 1 naming what is missing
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

FROM dependencies AS runtime
# Settings come only from the environment. Uploads go to S3-compatible storage; logs go to stdout.
ENV NODE_ENV=production ROLE=web HOST=0.0.0.0 PORT=4321
COPY --from=build /app/apps/control-plane/dist ./apps/control-plane/dist
USER node
EXPOSE 4321
ENTRYPOINT ["node", "apps/control-plane/dist/runtime/main.mjs"]
