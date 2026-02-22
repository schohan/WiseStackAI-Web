# Intial Setup

## Setup schema and test cases

Execute steps in [Phase 1 Foundation](docs/06-project-plan/phase-1-foundation.md)

Run these commands to intially setup schema and project scaffolding


1. Create database 

Create database manually and configure .env file

```
- Create database 'wisestackai'.
- configure environment variables for connection
```

2. Create database collections by running inital migration

```
pnpm db:migrate
```

Test
```
pnpm test:run
```


3. Seed permissions

```
pnpm db:seed
```

4. Create superadmin account

```
SUPERADMIN_EMAIL=<admin@someemail.com> SUPERADMIN_PASSWORD=<password> pnpm db:seed
```

5. Reset superadmin password (if needed)

```
SUPERADMIN_EMAIL=<admin@someemail.com> SUPERADMIN_PASSWORD=<new-password> pnpm db:reset-password
```

Test to ensure that schema is all good. 
NOTE: This does not test any application code as none has been generated yet.

```
pnpm test:run
```


