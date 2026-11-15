# Database Design

## Principles

- PostgreSQL is the system of record; Prisma is the ORM and migration tool.
- Use UUID primary keys, `created_at`/`updated_at`, UTC timestamps, and explicit status histories.
- Store money as integer minor units with ISO currency code; never as floating-point values.
- Preserve bids, financial transitions, verification decisions, and audit events as append-only history.
- Use soft deletion only where a business/legal retention rule allows it. Financial, bid, and audit records are never silently deleted.
- Partition or archive high-volume tables such as audit events, notifications, messages, and bid history as scale requires.
- Enforce referential integrity in the database. Use check constraints for non-negative quantities/money, valid enumerated states, and time ranges; use unique constraints for external provider event IDs, idempotency keys, active memberships, and auction bid sequence numbers.
- Treat records as platform-scoped with explicit owner/organisation references, rather than adding a misleading generic tenant ID. Authorisation is derived from ownership, active organisation membership, role, visibility, and lifecycle state.

## Identity, profiles, and access

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `users` | one-to-one farmer or buyer profile; many roles, sessions, consents | Core account and mobile/email identity |
| `roles`, `permissions`, `role_permissions`, `user_roles` | users to permissions | RBAC; ownership rules are enforced in policy code |
| `organisations`, `organisation_members` | buyer organisations and members | Supports procurement teams |
| `farmer_profiles` | user; many farms and listings | Includes preferred locale and onboarding state |
| `buyer_profiles` | user or organisation | Includes eligibility and reliability attributes |
| `farms`, `farm_addresses` | belongs to farmer; many lots | Farm verification is separate from user KYC |

`organisation_members` requires a unique active membership per `(organisation_id, user_id)` and a membership role. Buyer orders, auction participation, and operational activity retain both the acting user and, if present, acting organisation for historical accountability. A farmer's records are never implicitly visible to another farmer or a buyer organisation.

## Verification and evidence

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `verification_cases` | subject user/farm/lot; many checks/reviews | Type: mobile, identity, farm, produce, buyer eligibility |
| `verification_checks` | belongs to a case | Provider/manual/OTP evidence and state transitions |
| `verification_reviews` | case, reviewer user | Authorised human decisions and reason codes |
| `identity_documents` | user and asset | Strictly protected metadata/access policy |
| `farm_inspections`, `produce_inspections` | farm/lot and inspector | Physical inspection evidence |
| `organic_certifications` | farm and/or listing | Certificate status, validity, evidence asset |
| `media_assets` | owner/entity references | S3 key, checksum, MIME type, access classification |

`verification_cases` must never be conflated: a verified mobile number does not establish legal identity; identity verification does not approve a farm; farm approval does not attest to a particular produce lot.

## Catalogue and listings

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `crops`, `crop_varieties` | referenced by lots | Managed catalogue data |
| `produce_lots` | farm, farmer; many quality attributes/assets/listings | Quantity, unit, harvest details, quality representation |
| `lot_quality_attributes` | lot | Structured grade, moisture, size, etc. |
| `listings` | produce lot; may have auction | Visibility, availability, fixed-price eligibility |
| `listing_price_options` | listing | Fixed price and confidential reserve price controls |
| `listing_availability` | listing | Remaining/reserved/sold quantity history |

Confidential reserve values belong in a sensitive `listing_reserve_terms` record rather than the standard buyer-facing listing read model. That record is encrypted or protected through a managed encrypted-field strategy, is visible only to the owning farmer and narrowly authorised services/operations roles, and produces a sensitive-access audit event. It is excluded from buyer-facing views, search indexes, exports, caches, events, and application logs.

## Auctions and offers

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `auctions` | listing; many participants/bids | Start/end time, state, authoritative close/version, immutable rules snapshot |
| `auction_participants` | auction and buyer | Eligibility snapshot at entry |
| `bids` | auction, participant | Immutable amount, sequence number, received timestamp, status |
| `bid_security_holds` | bid/participant/payment reference | Provider-backed only; no internal custody |
| `auction_recommendations` | auction; selected offer | Explainable ranked output and factors snapshot |
| `farmer_sale_decisions` | auction/listing, farmer | Explicit accept/decline decision and timestamp |

Bid creation uses a serializable transaction or equivalent per-auction locking policy. Enforce a unique `(auction_id, sequence_number)` and a documented bid increment/policy validation. The transaction reads the authoritative server time and applies the snapshotted soft-close rule when appropriate. Never update bid amounts in place; model cancellation or rejection as a status transition with history/reason. Store the auction's initial rule snapshot, configured extension window/duration/cap, final close time, and close transition version so the close decision can be reproduced.

## Orders, payments, and settlement

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `orders`, `order_items` | buyer, farmer, listing/lot | Created after farmer approval or permitted fixed-price confirmation |
| `order_status_history` | order | Append-only state transition log |
| `payment_intents`, `payment_attempts` | order, external provider reference | Provider-neutral transaction abstraction |
| `payment_webhook_events` | provider delivery; processing record | Signature result, idempotency, raw payload retention policy |
| `refunds` | payment/order | Provider reference and approval state |
| `commission_rules`, `commission_charges` | order | Versioned disclosed policy and calculated result |
| `settlements`, `payouts` | farmer/order/payment | Accounting state, provider-backed settlement where enabled |
| `reconciliation_records` | payment/settlement | Provider-report matching and exception handling |

The provider-neutral lifecycle distinguishes: payment/bid-security creation, pending provider action, authorised/held when supported, captured/paid, failed/cancelled/expired, refund requested/approved/processed/failed, settlement calculated/eligible/submitted/paid/failed, and reconciliation matched/exception/resolved. State transitions are append-only and tied to provider references, webhook receipts, idempotency keys, and actor/service audit records. A bid-security hold is only a provider-backed authorisation or supported provider flow; the application does not represent it as platform-held money.

Model the accounting/financial lifecycle as an internal ledger or immutable journal in a later finance phase. Do not treat a platform record as legal custody of buyer money. Provider capabilities and applicable regulation determine the permitted flow.

## Logistics, communications, and support

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `logistics_quotes` | order/listing and carrier | Cost estimates, expiry, assumptions |
| `shipments`, `shipment_events`, `delivery_proofs` | order | Carrier state and delivery evidence |
| `whatsapp_conversations`, `whatsapp_messages`, `whatsapp_templates` | user/conversation | External message IDs and template locale |
| `notifications`, `notification_deliveries` | user | Channel, locale, delivery status |
| `support_tickets`, `support_messages`, `support_assignments` | user/order/listing | AI triage plus human resolution trail |

## Governance and operational data

| Entity | Key relationships | Notes |
| --- | --- | --- |
| `audit_logs` | actor, target, request context | Append-only security and operations events |
| `consent_records` | user, consent version | Locale/version/time and withdrawal state |
| `admin_actions` | admin user, target | High-risk operation reason and approval trail |
| `feature_flags`, `platform_settings` | scoped configuration | Versioned, auditable operational settings |

## Critical relationship map

```text
users ──1 farmer_profiles ──< farms ──< produce_lots ──< listings
users ──1 buyer_profiles ──< auction_participants ──< bids >── auctions
listings ──0..1 auctions ──< auction_recommendations ──1 farmer_sale_decisions
listings ──< order_items >── orders ──< payment_intents / settlements / shipments
users ──< verification_cases / support_tickets / notifications / audit_logs
produce_lots ──< media_assets / produce_inspections / organic_certifications
```

## Privacy, retention, and access

`audit_logs` must record actor/service identity, impersonation/delegation context, action, target, request/correlation ID, result, reason where required, and redacted before/after state. Financial transition, verification-decision, sensitive-data access, administrative override, permission change, and auction-close events are mandatory audit categories. Production application roles receive no update/delete privilege on immutable-history tables.

Personally identifying documents, payment metadata, support content, reserve prices, and farm coordinates require classification and least-privilege policies. Define data-retention schedules with legal counsel before production launch. The application should retain only the minimum webhook payload and provider data needed for reconciliation, dispute handling, and regulatory obligations. `consent_records` capture purpose, version, locale, source, timestamp, and withdrawal; requests for access, correction, export, deletion, or anonymisation are tracked with legal-retention exceptions and outcome audit records.
