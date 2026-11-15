# Development Roadmap

## Delivery approach

Build vertical slices in dependency order. Each phase must include access control, auditability, localisation requirements, automated tests, and operational documentation appropriate to its risk. A phase is not permission to activate a third-party provider without its commercial, security, privacy, and legal approvals.

## Phase plan

| Phase | Scope | Primary outcomes |
| --- | --- | --- |
| 01 | Architecture and planning | This documentation, module boundaries, data/API conventions, environment template |
| 02 | Design-system foundation | Tokens, multilingual typography, components, responsive/accessibility standards, navigation and screen concepts; no application workflows or provider connections |
| 03 | Identity and access | Authentication, roles, permissions, consent, locale preferences |
| 04 | Farmer onboarding | Farmer profile, farm profile, mobile/OTP workflow, portal baseline |
| 05 | Buyer onboarding | Buyer profile/organisation, eligibility workflow, buyer portal baseline |
| 06 | Verification | Hybrid KYC workflow, review queues, farm and produce inspections, evidence storage |
| 07 | Catalogue and listings | Crops, lots, media, quality, organic claims, farmer listing workflow |
| 08 | Marketplace discovery | Search, filtering, listing pages, buyer-facing localization/accessibility |
| 09 | Auction platform | Auction lifecycle, immutable bids, real-time updates, farmer decision workflow |
| 10 | Fixed-price commerce | Eligible fixed-price purchase path, orders, farmer confirmation rules |
| 11 | Payments and commissions | Provider adapter, webhooks, bid security, refunds, disclosed commission calculation |
| 12 | Logistics | Quotes, assignment, shipment tracking, delivery confirmation |
| 13 | WhatsApp assistant | Meta adapter, multilingual conversations, listing/onboarding workflows |
| 14 | AI services | Produce-review assistance, recommendation explanation, support triage, human escalation |
| 15 | Support operations | Customer support, AI handoff, agent workflows, SLAs, knowledge base |
| 16 | Admin operations | Moderation, verification/payment/logistics queues, audit/reporting tools |
| 17 | Reliability and security | Load tests, threat modeling, observability, backup/restore, disaster-recovery drills |
| 18 | Production readiness | AWS hardening, compliance review, pilot launch controls, rollout and incident playbooks |

## Initial implementation order

The first executable engineering milestone after the design-system foundation should produce a local developer experience only: monorepo setup, a health endpoint, a basic Next.js shell, migration tooling, strict configuration validation, test runners, and CI checks. It should not introduce provider credentials, real payment flows, or production personal data.

## Quality gates

- Unit tests for domain policies and services.
- Integration tests against PostgreSQL for auction, financial, and state-transition rules.
- Playwright coverage for farmer, buyer, and operations critical paths.
- Webhook contract/idempotency tests for each enabled provider.
- Dependency checks, linting, formatting, strict TypeScript, and migration review in CI.
- Structured logs, traces/metrics, alerts, backups, and restore testing before production.

## Risks requiring product/legal review

- Payment-provider marketplace/settlement features and applicable Indian regulatory requirements.
- KYC provider selection, permissible data use, retention, and verification policy.
- Commission disclosure, refund, dispute, tax, invoicing, and payout obligations.
- Consent, privacy, language accessibility, and data-location obligations.
- Auction rules including reserve-price treatment, bid security, anti-manipulation controls, and cancellation policy.
- AI review limitations, human-review escalation, and customer communication policy.

## Definition of done for Phase 01

- Architecture, database, API, and roadmap documents are present and aligned.
- AWS-oriented but provider-neutral integration boundaries are defined.
- Multilingual and farmer-final-approval requirements are explicit.
- No application features, secrets, external credentials, or real business data have been added.
