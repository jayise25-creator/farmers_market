# Farmer Marketplace

A premium, farmer-first agricultural marketplace for India. Farmers can register and list produce through WhatsApp and a web portal; verified buyers can discover lots, bid in auctions, or buy eligible fixed-price listings.

## Phase 01 status

This repository currently contains the approved technical foundation, Phase 02 design-system documentation, and planning documents. It deliberately contains no product implementation, provider credentials, real customer data, or production integrations.

The main transaction principle is simple: auctions are primary, fixed-price sales are optional, and a farmer always gives the final approval. Recommendations can inform that decision; they never accept an offer automatically.

## Planned workspace

```text
apps/web                 Next.js marketplace, farmer portal, and admin UI
apps/api                 NestJS modular-monolith API and workers
packages/api-contracts   Shared API schemas and DTO types
packages/domain          Shared stable domain types and constants
packages/i18n            Locale metadata and translation types
packages/ui              Optional shared UI primitives
packages/config          Shared lint, test, and TypeScript configuration
prisma                   Prisma schema and migrations
infrastructure           Future AWS IaC and deployment definitions
docs                     Supplementary technical documentation
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [API_CONVENTIONS.md](API_CONVENTIONS.md), and [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

## Prerequisites for the implementation phase

- Node.js 24.22.1 LTS (stable Prisma 7 runtime; a Prisma 8 migration is deferred)
- npm 10+ (or a single chosen workspace package manager)
- Docker Desktop for local PostgreSQL and Redis
- An AWS account and approved provider accounts only when their integration phase begins

## Intended development commands

These commands become available after Phase 02 initializes the workspace applications and package manifests:

```powershell
npm install
npm run dev
npm run test
npm run test:e2e
npm run lint
npm run db:migrate
```

Do not add production credentials to `.env`. Start from `.env.example`; real values belong in local untracked environment files or AWS Secrets Manager.

## Documentation

- [Architecture](ARCHITECTURE.md): module boundaries, deployment, security, and scaling approach.
- [Database design](DATABASE_DESIGN.md): entities, relationships, data integrity, and sensitive-data handling.
- [API conventions](API_CONVENTIONS.md): REST, WebSocket, webhook, and error conventions.
- [Development roadmap](DEVELOPMENT_ROADMAP.md): staged implementation plan and integration sequence.
- [Design system](DESIGN_SYSTEM.md): visual tokens, multilingual typography, component standards, responsive rules, and accessibility baseline.
- [Screen concepts](SCREEN_CONCEPTS.md): permission-safe representative designs for public, buyer, farmer, and admin experiences.
- [Local backend setup](docs/local-development.md): reproducible Node 26, PostgreSQL, migration, seed, and testing instructions.

## Future integrations

| Integration area | Provider strategy | Intended purpose |
| --- | --- | --- |
| WhatsApp | Meta WhatsApp Cloud API adapter | Farmer registration, listing, notifications, support |
| Payments | Provider-neutral adapter; evaluate Razorpay/Cashfree | Payments, bid security, refunds, settlement support |
| Identity verification | Approved Indian KYC provider adapter | Identity checks and document verification |
| AI | Provider-neutral AI adapter | Produce review assistance, recommendation, support triage |
| Storage | S3-compatible storage adapter; AWS S3 initially | Produce media, inspection evidence, documents |
| Logistics | Carrier/aggregator adapters | Quotes, assignment, tracking, delivery proof |
| Communications | SMS/email/push adapters | Transactional notifications and fallback alerts |
| Maps | Map/geocoding adapter | Farm address normalization, logistics estimates |
| Observability | CloudWatch initially, portable telemetry interfaces | Logs, metrics, traces, alerts |

All providers require legal, security, commercial, and data-processing review before activation.

## Guiding principles

- Farmer registration and listing remain free.
- Commission is disclosed and charged only after a successfully completed transaction.
- Buyers must be verified before auction participation.
- KYC, farm, and produce verification are distinct and auditable.
- Bids and administrative actions are immutable/auditable records.
- English, Hindi, Odia, Kannada, Marathi, Bengali, Punjabi, Telugu, Tamil, and Gujarati are supported from the initial architecture.
- No independent escrow or fund-holding system is created without legal and payment-provider approval.
