# Architecture

## Overview

The platform starts as a TypeScript modular monolith: a Next.js frontend and one NestJS deployment with independently owned domain modules. This provides one deployable business backend while preserving clear interfaces that can later be extracted only when scale, ownership, or reliability warrants it.

## Applications and packages

```text
apps/
  web/                         Next.js application
    src/app/(public)/          Public discovery and marketing routes
    src/app/(buyer)/           Buyer workspace, auctions, orders
    src/app/(farmer)/          Farmer portal
    src/app/(admin)/           Internal operations portal
    src/features/              Domain-oriented client features
    src/i18n/                  Locale routing, catalogs, formatting
  api/                         NestJS HTTP, WebSocket, worker entry points
    src/common/                Auth, guards, validation, errors, logging
    src/config/                Validated typed configuration
    src/database/              Prisma, transactions, migrations support
    src/integrations/          Provider interfaces and implementations
    src/modules/               Domain modules listed below
    src/workers/               Queue consumers and scheduled work
packages/
  api-contracts/               Shared public API schemas/types
  domain/                      Shared enums, value types, policy constants
  i18n/                        Supported-locale metadata and shared types
  ui/                          Optional design-system primitives
  config/                      Shared compiler, lint, and testing config
```

The web application uses Tailwind CSS and shadcn/ui. It is mobile-first for farmers and makes accessibility, slow-network resilience, locale-aware formatting, and low-bandwidth media delivery baseline requirements.

## Domain modules

| Module | Responsibility |
| --- | --- |
| Identity and access | Authentication, users, sessions, roles, policy checks, consent |
| Farmer management | Farmer profiles, farms, preferences, onboarding |
| Buyer management | Buyer/organisation profiles, eligibility, reliability signals |
| Verification | Mobile, identity, farm, produce verification; inspection and manual review |
| Catalogue | Crops, quality attributes, produce lots, listings, media |
| Organic marketplace | Organic claims, certification evidence, organic discovery |
| Auction | Auction lifecycle, participants, bids, bid security, recommendation, farmer decision |
| Commerce | Fixed-price orders, order lifecycle, invoices, farmer approval |
| Payments and settlement | Provider adapters, webhooks, refunds, commission, payouts, reconciliation |
| Logistics | Quotes, carrier assignment, shipment tracking, delivery proof |
| WhatsApp | Conversations, templates, inbound webhooks, guided workflows |
| AI services | AI orchestration, evidence review, recommendation, safe human escalation |
| Media | S3 upload authorization, media metadata, access policy |
| Notifications | WhatsApp, SMS, email, push dispatch and delivery records |
| Support | AI triage, human tickets, messaging, SLAs, knowledge articles |
| Admin operations | Moderation, queues, reporting, operations tools |
| Audit and compliance | Append-only audit events, retention, access investigation |

Modules communicate through explicit application-service interfaces and domain events within the process. They must not access another module's tables directly except through a documented read model or service interface.

## Data ownership and access boundary

This is a single platform, not a multi-tenant database. Resource ownership is nevertheless explicit: farmer-owned records carry a farmer profile/farm owner reference; buyer activity carries a buyer profile and, where applicable, an organisation reference; operations records carry actor and subject references. An organisation member can act only for organisations to which they have an active, appropriately privileged membership.

Every repository query and mutation must apply the applicable owner, organisation, visibility, and state policy server-side. IDs alone never grant access. Database foreign keys, unique constraints, check constraints, optimistic version columns, and transactions enforce integrity; application policy enforces who may see or change a valid row. Background jobs and administrators use named service/admin identities and produce the same audit records as interactive users.

## Sale and auction model

1. A farmer creates a lot and listing through WhatsApp or web.
2. Listing eligibility depends on the relevant verification state.
3. The farmer can enable an auction, fixed-price purchase, or both as policy allows.
4. A confidential reserve price is encrypted/access-controlled and never exposed to buyers.
5. Only eligible verified buyers can place bids.
6. Each accepted bid is transactionally persisted, sequence-numbered, and published through WebSockets.
7. At auction close, the system produces an explainable recommendation using net realisation, buyer reliability, logistics cost, verification, and policy criteria.
8. The farmer accepts or declines an eligible recommended offer. No AI process can accept on their behalf.
9. Acceptance creates an order and begins the approved payment and logistics flow.

Fixed-price purchases follow the same farmer-confirmation, order, payment, verification, logistics, and audit controls.

### Concurrency, close, and anti-manipulation

The API server is the sole time authority. A bid is eligible only when the database transaction observes the auction as open at the authoritative server timestamp. Concurrent bids are serialized per auction, assigned an immutable increasing sequence number, and ordered by that sequence; a client clock, WebSocket arrival order, or retry cannot change priority.

Auction rules are snapshotted when an auction opens, including increment policy, eligibility criteria, cancellation policy, and soft-close/anti-sniping settings. The default architecture supports a configurable soft-close window: a valid bid in the configured final window extends the close by the configured duration, capped by a configured maximum extension. The exact values are a product-policy decision and are recorded in the auction rule snapshot, not read from mutable global settings during close.

Closing, extension, and winner recommendation use one transactional state transition. Once the final close transition succeeds, later bids are rejected deterministically. Retries use idempotency keys; rejected, withdrawn, and administratively invalidated bids retain a reason and history. Operations overrides require an authorised role, reason, and immutable audit event.

## Integration boundaries

Integration interfaces are owned by the relevant domain module and implemented in `apps/api/src/integrations`. Domain code never directly depends on provider SDKs.

```text
PaymentGateway        create payment, verify/refund, webhook normalization
KycProvider           identity/document checks
MessagingGateway      WhatsApp/SMS/email delivery
ObjectStorage          presigned upload, object retrieval/deletion policy
AiProvider             structured analysis and recommendation support
LogisticsProvider      quotes, booking, tracking
MapsProvider            geocoding and distance/route estimate
```

Provider webhook handlers first verify signatures, write an idempotent receipt, then enqueue/retry normalized processing. Payment providers are selected only after legal and marketplace-settlement review; the application must not independently custody funds or claim escrow functionality.

## AWS baseline

```text
CloudFront → Next.js web
                    │
               ALB / API ingress → ECS/Fargate NestJS API
                                        ├── Amazon RDS PostgreSQL
                                        ├── ElastiCache Redis
                                        ├── S3 (documents and media)
                                        ├── SQS/EventBridge (async work)
                                        ├── CloudWatch (logs, metrics, alarms)
                                        └── Secrets Manager
```

PostgreSQL is authoritative for commercial state. Redis is used for rate limiting, cache, WebSocket fan-out coordination, and short-lived jobs; it is not the source of truth for bids. S3 object keys are private by default. The database stores metadata and access controls, while objects are accessed through constrained presigned URLs or CloudFront policies.

## Security and compliance controls

- Role-based permissions plus owner/organisation scope checks on every protected resource.
- OTP/mobile registration, approved third-party identity checks, manual review, and farm/produce inspections remain separate states.
- Encryption in transit, encryption at rest, minimal data collection, and sensitive document access logging.
- Secrets only in local untracked files for development and AWS Secrets Manager in production.
- Signed webhooks, idempotency keys, request validation, rate limits, structured logs, and audit trails.
- Financial state transitions and bid acceptance use database transactions, optimistic locking/version checks where needed, and immutable histories.
- AI is advisory: preserve inputs, version/model metadata, outcome, reviewer action, and escalation trail.
- Audit records capture actor/service identity, action, target, request/correlation ID, reason where required, outcome, and redacted before/after state. Application roles must not update or delete audit, bid, financial-transition, or verification-decision histories.
- Reserve prices are stored in a sensitive domain boundary and are excluded from buyer read models, search indexes, analytics exports, events, client logs, and support views unless access is explicitly authorised and audited.

## Internationalisation

Supported launch locales are `en`, `hi`, `or`, `kn`, `mr`, `bn`, `pa`, `te`, `ta`, and `gu`. Locale identifiers, message catalogs, content fallback, pluralization, number/date/currency formatting, and RTL readiness (for future language additions) belong in a dedicated i18n layer. User language preference is stored per profile and used for portal, WhatsApp, notifications, help, voice/video selection, and support routing.

Every system-generated message stores its selected locale and template/content version. If a translation is unavailable, the defined fallback is English while preserving the user-selected locale for later retry/review; business rules, currency calculations, and safety messages do not vary by translation. New locales require catalog, quality, accessibility, and communication-template review, not architecture changes.

## Consent, privacy, and retention

Capture purpose-specific, versioned consent with locale, timestamp, source, and withdrawal state. Consent withdrawal prevents future non-essential processing/communications but does not erase records that must be retained for a lawful contractual, financial, fraud-prevention, dispute, or regulatory purpose. Data-subject requests, access exports, correction, and deletion/anonymisation requests require an auditable workflow and a legal-retention review.

Data classification and retention schedules are configured per record class before production launch: identity documents, farm/inspection evidence, communications, support content, financial records, audit records, and provider webhook payloads. The platform stores the minimum data required, restricts sensitive data to authorised roles, and records access to identity documents, reserve prices, and financial/verification evidence.

## Scaling path

Begin with a single deployable API and modular database schema. Add read replicas, queues, worker scaling, CDN caching, and WebSocket horizontal scaling before considering module extraction. Potential future service boundaries are auctions, communications, search, AI processing, and logistics—not a premature requirement for Phase 01.
