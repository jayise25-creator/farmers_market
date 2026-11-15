# Local backend development

## Requirements

- Node.js `24.22.1` LTS (not an Alpha build), enforced by `.nvmrc` and `package.json`. Prisma CLI and Prisma Client are pinned together to stable `7.10.1`.
- npm 11 or newer.
- Docker Desktop for PostgreSQL 17.

## From a clean checkout

1. Copy `.env.example` to `.env` and replace every `REPLACE_ME` value with local, non-production credentials.
2. Run `docker compose up -d postgres`.
3. Run `npm install` to restore exact pinned dependencies from `package-lock.json`.
4. Run `npm run db:generate`.
5. Run `npm run db:deploy` to apply the committed migrations.
6. Run `npm run db:seed` to install only system roles, permissions, and supported locale configuration.
7. Run `npm run test` and `npm run test:integration`.
8. Run `npm run dev:api`; use `/api/v1/health/live` and `/api/v1/health/ready`.

## Database conventions

- Prisma 7 uses `prisma7.config.ts` for migration connection configuration and `@prisma/adapter-pg` for application connections. This is an intentional Prisma 7-only boundary; do not mix Prisma 8 packages or APIs into this workspace.
- `prisma migrate deploy` is the reproducible migration path from a clean database.
- `prisma migrate dev` is development-only and may create a migration after schema review.
- Set `TEST_DATABASE_URL` to a separate disposable PostgreSQL database before integration tests. Tests may create isolated synthetic fixtures there only; development/production seed data contains no marketplace users, farms, lots, listings, bids, orders, or transactions.
- Money uses PostgreSQL `numeric(19,4)` and Prisma `Decimal`. Never convert monetary values to JavaScript `number`; API serializers emit decimal strings.
- PostgreSQL 17 provides `gen_random_uuid()` natively, so no UUID extension migration is created.

## Secret handling

- `.env` is ignored by Git; `.env.example` contains placeholders only.
- Do not log `DATABASE_URL`, access tokens, API keys, identity documents, webhooks, or reserve terms.
- Production credentials are supplied through AWS Secrets Manager/injected service environment, never committed files.
