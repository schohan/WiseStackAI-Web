# Runbook: Create an environment's database

## What and when

Before an environment first runs, its MongoDB database has to exist, with the schema, indexes and seeds in it and a first superadmin. This page covers every environment (`dev`, `test`, `staging`, `production`) and every place MongoDB can run: on your machine outside Docker, on a server, on MongoDB Atlas, or inside the environment's Docker stack. The steps are the same on a laptop and on a server.

| Environment | Database | Settings on a laptop | Settings on a server |
| --- | --- | --- | --- |
| dev (alias `local`) | `wisestack_dev` | `deploy/.local/dev/`, or the root `.env` for `pnpm dev` | `~/wisestack/dev/config/` |
| test (alias `e2e`) | `wisestack_test` | `deploy/.local/test/`, or the root `.env.e2e` for `pnpm dev:e2e` | `~/wisestack/test/config/` |
| staging (alias `stage`) | `wisestack_staging` | `deploy/.local/staging/` | `~/wisestack/staging/config/` |
| production (alias `prod`) | `wisestack_production` | `deploy/.local/production/` | `~/wisestack/production/config/` |

Rules for every environment:

- **One database per environment**, named as above. For staging and production, `migrate` refuses any other name, so a staging config can't touch the production database. Older dev and test databases with other names keep working.
- **One database user per environment**, with `readWrite` on that database only. Never share a user, a password or a server between staging and production.
- **A replica set, never a standalone server.** Sign-up and other auth steps use transactions, which only a replica set (or mongos) runs. One node is enough. Atlas always is one; the stack's `mongo` container (`DB_MODE=container`) and CI start as one; a `mongod` you run yourself needs [the one-time setup in section 2](#make-it-a-replica-set). The app, `migrate` and `pnpm db:migrate` refuse a standalone server with a message that links here.
- MongoDB 7 is what the Docker stack runs and what CI and the tests use.

## 1. Choose where MongoDB runs

`DB_MODE` in the environment's `deploy.env` records the choice. `deploy/ops init <env> --db <mode>` writes it on a laptop.

| `DB_MODE` | MongoDB runs | Setup | Good for |
| --- | --- | --- | --- |
| `host` (laptop default) | Outside Docker: on this machine, or on another server you run | [Section 2](#2-mongodb-outside-docker) | Every env on a laptop, and `pnpm dev`: one `mongod`, a database per env; a server with its own `mongod` |
| `container` | In the environment's Docker stack, data in the `wisestack-<env>_mongo-data` volume | None: `deploy/ops up` starts it | A LAN server with no `mongod` of its own. On a laptop it starts one MongoDB per running env, so the laptop uses `host` instead. |
| `atlas` (server default) | MongoDB Atlas | [Section 3](#3-mongodb-atlas) | Staging and production |

With `DB_MODE=atlas`, staging and production also require an Atlas URL (`mongodb+srv://…mongodb.net`). `host` checks only the database name.

## 2. MongoDB outside Docker

### Install and start it

macOS (Homebrew):

```bash
brew tap mongodb/brew
brew install mongodb-community@7.0
brew services start mongodb-community@7.0
```

Ubuntu or Debian: add MongoDB's apt repository for 7.0 (see MongoDB's "Install MongoDB Community Edition" page for your release), then:

```bash
sudo apt-get install -y mongodb-org
sudo systemctl enable --now mongod
```

### Make it a replica set

Once per `mongod`. It keeps the data that's already there.

1. Add to the config file (`/opt/homebrew/etc/mongod.conf` with Homebrew on Apple silicon, `/usr/local/etc/mongod.conf` on Intel, `/etc/mongod.conf` on Linux):

   ```yaml
   replication:
     replSetName: rs0
   ```

2. Restart it: `brew services restart mongodb-community@7.0`, or `sudo systemctl restart mongod`.
3. Start the set, naming the member as this machine sees itself:

   ```bash
   mongosh --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] })'
   ```

Check it, after a few seconds (`scripts/mongostart` does this too):

```bash
mongosh --quiet --eval 'db.hello().setName + " primary: " + db.hello().isWritablePrimary'
```

`rs0 primary: true` is right. That is all `dev` and `test` need on a laptop: `mongodb://127.0.0.1:27017/wisestack_dev` works with no user.

### Add a login (servers, and laptop copies of staging or production)

1. Create an administrator while access control is still off:

   ```bash
   mongosh admin --eval 'db.createUser({ user: "admin", pwd: passwordPrompt(), roles: ["root"] })'
   ```

2. Turn access control on in the config file (`/opt/homebrew/etc/mongod.conf` with Homebrew on Apple silicon, `/usr/local/etc/mongod.conf` on Intel, `/etc/mongod.conf` on Linux):

   ```yaml
   security:
     authorization: enabled
   ```

   Restart it: `brew services restart mongodb-community@7.0`, or `sudo systemctl restart mongod`.

3. Create the environment's user, with access to its database only:

   ```bash
   mongosh -u admin -p --authenticationDatabase admin --eval '
     db.getSiblingDB("admin").createUser({
       user: "wisestack-staging",
       pwd: passwordPrompt(),
       roles: [{ role: "readWrite", db: "wisestack_staging" }]
     })'
   ```

   The URL is then `mongodb://wisestack-staging:PASSWORD@127.0.0.1:27017/wisestack_staging?authSource=admin`. Percent-encode reserved characters in the password (`@` is `%40`, `/` is `%2F`).

### Let the Docker stack reach it

Containers reach the machine they run on as `host.docker.internal`, so a stack's `control.env` uses that name where your own tools use `127.0.0.1`. `deploy/ops init --db host` writes it that way, and `scripts/initdb` swaps it back when it runs on the machine.

The stack's URL also ends in `?directConnection=true` (`&directConnection=true` after other options). The replica set names its member `localhost:27017`; without that option the driver would follow that name, which inside a container is the container itself. `deploy/ops check` fails a `DB_MODE=host` URL without it.

- **macOS and Windows (Docker Desktop):** nothing else to do.
- **Linux:** `host.docker.internal` is the Docker bridge address, usually `172.17.0.1`, and `mongod` listens only on `127.0.0.1` by default. In the config file set `net.bindIp: 127.0.0.1,172.17.0.1`, keep `authorization: enabled`, restart `mongod`, and if `ufw` is active allow the Docker networks: `sudo ufw allow from 172.16.0.0/12 to any port 27017 proto tcp`.
- **MongoDB on another server:** set `DB_MODE=host` and put that server's address in `DATABASE_URL`. Open its port only to the hosts that run the app.

## 3. MongoDB Atlas

Do this once per environment, in a separate Atlas project per environment so access lists and users can't overlap.

1. **Cluster.** Staging can use Flex or M0. Production should use M10 or larger, which includes continuous cloud backup and point-in-time restore; M0 has no backups.
2. **Database user** (Database Access, password authentication). Create one user, for example `wisestack-<env>`, and under "Specific privileges" grant `readWrite` on `wisestack_<env>` only. Use a generated password.
3. **Network access.** Add the public IPv4 address of each host that runs the app as a `/32` (`provision.sh` prints a server's address). From a laptop, add your current address and remove it when you're done. Don't add `0.0.0.0/0`.
4. **Connection string.** Copy the `mongodb+srv://…mongodb.net/` string from "Connect" and put the database name in the path:

   `mongodb+srv://wisestack-staging:PASSWORD@cluster0.abcde.mongodb.net/wisestack_staging?retryWrites=true&w=majority`

The database itself is created on the first write.

## 4. Write the settings

- **Laptop, with deploy/ops:** `deploy/ops init <env> --db host` (or `--db atlas`, or `--db container`). It writes `deploy/.local/<env>/` with fresh secrets and a superadmin login. Put your URL in `DATABASE_URL` in that folder's `control.env`. `deploy/ops up` runs `init` with the default, `--db host`: every env on the laptop uses its one `mongod`, each in its own `wisestack_<env>` database. To change the mode later, edit `DB_MODE` in `deploy.env` **and** `DATABASE_URL` in `control.env` together (`mongo:27017` for `container`, `host.docker.internal:27017` for `host`, both with `?directConnection=true`). `deploy/ops db init` stops with a clear message when they disagree.
- **Laptop, `pnpm dev` only:** put `DATABASE_URL` and the settings from [laptop setup](../../SETUP.md) in the root `.env` (dev) or `.env.e2e` (test).
- **Server:** copy the templates in `deploy/vps/env/` into `~/wisestack/<env>/config/` as the [VPS playbook](../../deploy/vps/README.md#5-write-the-environment-config) describes, and set `DB_MODE` and `DATABASE_URL`.

The superadmin comes from `bootstrap.env` (`SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`, `SUPERADMIN_PASSWORD`), or from the same keys in the root `.env` file.

## 5. Create the schema and the first superadmin

```bash
deploy/ops db init <env>
```

- With `DB_MODE=container` it runs the image's `migrate` command in the stack, building the image first if needed.
- Otherwise it runs `scripts/initdb <env>` on this machine with Node, without Docker, on the stack's settings. `pnpm initdb <env>` is the same script for `pnpm dev`'s settings; both need `pnpm install` first.

Either way, it checks the target (the database name, and Atlas when `DB_MODE=atlas`), applies the migrations (collections and indexes), then the seeds: roles and permissions, the superadmin and its organization, system configuration, billing tiers and benchmark scenarios. Applied steps are recorded in `_migrations` and `_seeds`, so a rerun applies only what is new. `deploy/ops up` and `deploy/ops release` run the same step themselves.

`scripts/initdb` reads the caller's settings: from `deploy/ops`, the environment's settings folder; as `pnpm initdb`, the root file `pnpm dev` reads (`.env`, `.env.e2e`, `.env.staging` or `.env.production`), or the folder when there is no root file.

## Test it

```bash
mongosh "<DATABASE_URL as seen from this machine>" --quiet --eval 'db.getCollection("_migrations").countDocuments()'
```

A count above zero means the migrations ran. Then sign in as the superadmin: `deploy/ops status <env>` prints the site's address, and the login is in `bootstrap.env`.

## Failure modes

| Message | Cause and fix |
| --- | --- |
| `DATABASE_URL must name the database wisestack_staging in its path` | The URL's path names another database, or none. Put `/wisestack_<env>` before the `?`. |
| `DATABASE_URL must be an Atlas mongodb+srv:// URL (DB_MODE=atlas)` | The database isn't on Atlas: set `DB_MODE=host` (or `container`) in `deploy.env`. |
| `runs inside its Docker stack (DB_MODE=container)` from `initdb` | That database is only reachable from its stack: run `deploy/ops db init <env>`. |
| `points at the in-stack container 'mongo'` from `initdb`, or `getaddrinfo ENOTFOUND mongo` | `DB_MODE` is `host` (or `atlas`) but `DATABASE_URL` still names the stack's `mongo` container, usually because the settings were written with `--db container` and only `DB_MODE` was changed. Set `DATABASE_URL=mongodb://host.docker.internal:27017/wisestack_<env>?directConnection=true`, or set `DB_MODE=container`. |
| `MongoDB is a standalone server, but WiseStackAI needs a replica set` (app log, `migrate`, `pnpm db:migrate`) | The `mongod` was never made a replica set: [make it one](#make-it-a-replica-set). The app stops trying to connect until it restarts. |
| `Transaction numbers are only allowed on a replica set member or mongos` | A build from before 2026-12-16 on a standalone server. Make the server a replica set, then rebuild. |
| `DATABASE_URL needs directConnection=true with DB_MODE=host` from `deploy/ops check`, or containers time out reaching `localhost:27017` | Add `?directConnection=true` (or `&directConnection=true`) to `DATABASE_URL`: see [letting the stack reach it](#let-the-docker-stack-reach-it). |
| `connect ECONNREFUSED 127.0.0.1:27017` | `mongod` isn't running, or listens elsewhere. |
| `Authentication failed` | Wrong user or password, `authSource=admin` missing, or an unencoded reserved character in the password. |
| Containers time out reaching `host.docker.internal:27017` (Linux) | `mongod` doesn't listen on the Docker bridge, or `ufw` blocks it: see [section 2](#let-the-docker-stack-reach-it). |
| Atlas `Server selection timed out` | This host's address isn't in the Atlas network access list. |

## Undo

- **In-stack database:** `deploy/ops down <env> --volumes` deletes it, with the uploads and certificates (it asks first).
- **Outside Docker or on Atlas:** check the URL names the environment you mean, then `mongosh "<DATABASE_URL>" --eval 'db.dropDatabase()'`. This can't be undone; take `deploy/ops backup <env>` first if the data matters.

## Code path

1. `deploy/ops` (`db init`, `up`) picks the container or the machine by `DB_MODE`.
2. `scripts/initdb` loads the settings and sets `ENVIRONMENT`, then runs `pnpm db:migrate` and `pnpm db:seed`.
3. `src/lib/db/database-target.ts` checks the target; `src/lib/db/run-migrations.ts`, `src/lib/db/run-seeds.ts` and the image's `migrate` command (`src/runtime/migrate.ts`) all call it.
4. `deploy/vps/environment.sh` maps environment names and finds each environment's settings folder.
