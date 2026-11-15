# API Conventions

## Scope

The NestJS API exposes versioned REST endpoints and narrowly scoped WebSocket channels for live auctions. APIs are documented through OpenAPI. Internal modules communicate through typed application services and domain events, not undocumented controller calls.

## REST conventions

- Prefix all public endpoints with `/api/v1`.
- Use plural resource names: `/api/v1/listings`, `/api/v1/auctions`.
- Use JSON with `camelCase` fields and ISO 8601 UTC timestamps.
- Use UUIDs for resource identifiers.
- Validate request payloads at the boundary and return only documented response shapes.
- Use cursor pagination: `?limit=25&cursor=<opaque-value>`.
- Support filtering and sorting with explicitly documented query parameters.
- Require an `Idempotency-Key` header for payment, bid, order, and other mutation-sensitive endpoints.
- Propagate/return a request correlation ID (`X-Request-Id`).

Example pagination response:

```json
{
  "data": [],
  "page": { "nextCursor": null, "hasMore": false }
}
```

## Error response

```json
{
  "error": {
    "code": "AUCTION_BID_TOO_LOW",
    "message": "The bid does not meet the current minimum increment.",
    "details": [],
    "requestId": "uuid"
  }
}
```

Error codes are stable, machine-readable domain constants. Messages are safe for clients and localisable; diagnostic detail belongs in structured server logs. Use standard HTTP codes: `400` invalid request, `401` unauthenticated, `403` unauthorized, `404` absent/not visible, `409` state conflict, `422` valid syntax but business-rule failure, `429` rate limited, and `5xx` server/provider failures.

## Authentication and authorization

- Browser clients use a secure session/token strategy defined during the identity phase.
- Every protected endpoint applies authentication, role/permission checks, and ownership/organisation scope checks.
- Acting-on-behalf-of-organisation context is server-derived from an active membership; a client cannot select an arbitrary organisation ID to expand access.
- High-risk financial or administrative mutations can require fresh authentication or step-up checks.
- Never rely on a client-provided role, price, reserve amount, verification result, or payment status.

## Identity and access endpoints

Phase 04 adds `POST /auth/otp/challenges`, `POST /auth/otp/challenges/{id}/verify`, `POST /auth/refresh`, `POST /auth/logout`, and `GET /auth/sessions`. OTP request responses are enumeration-safe; OTP values, refresh tokens, invitation tokens, and full acceptance URLs never appear in logs. Refresh tokens rotate on every use, and reuse revokes the affected session family.

Organisation access uses `POST /organisations`, `POST /organisations/{id}/invitations`, `POST /organisation-invitations/accept`, and `DELETE /organisations/{id}/invitations/{invitationId}`. An invitation acceptance token is returned only when an authorised organisation administrator creates it, is stored only as a hash, expires after the configured period, and must be accepted by an authenticated user with the invited verified mobile number.

## Auction API rules

`POST /api/v1/auctions/{auctionId}/bids` validates buyer eligibility, auction state, bid increment, anti-manipulation policy, and any bid-security requirement inside a transaction. The server assigns the authoritative sequence number and received timestamp.

The server evaluates every bid against the persisted rule snapshot and its own clock. A valid bid inside the persisted soft-close window atomically updates the close time subject to its configured cap; after the authoritative close transition, bids return a stable closed/conflict error. Responses include the resulting auction version/sequence so clients can resynchronise. WebSocket messages are notifications only and never establish bid ordering.

`POST /api/v1/auctions/{auctionId}/decision` is farmer-only and records explicit acceptance or decline. A recommendation endpoint can expose the factors and explanation appropriate to the farmer; it is never an auto-accept command.

## WebSocket conventions

- WebSockets deliver near-real-time auction updates, never bypass REST/business validation.
- Authenticate on connection and authorize every channel subscription.
- Channel names are resource-scoped, for example `auction:{auctionId}`.
- Events include schema version, auction ID, server sequence, and server timestamp.
- Clients reconnect and resynchronize from REST/authoritative sequence numbers after any gap.
- Event types include `auction.updated`, `bid.accepted`, `bid.rejected`, `auction.ending`, and `auction.closed`.
- No event, error payload, API response, log field, or analytics export may include another farmer's confidential reserve price or raw restricted verification/payment evidence.

## Webhooks

- Provider webhooks have dedicated endpoints such as `/api/v1/webhooks/payments/{provider}`.
- Verify the provider signature before processing.
- Persist a receipt with provider event ID and processing status before side effects.
- Enforce unique provider-event identity, idempotently process retries, and queue slow work.
- Store raw payloads only according to data-classification and retention policy.
- Return promptly after a valid receipt; retries/reconciliation resolve delayed work.

Webhook processing must map provider events to the documented payment lifecycle, preserve an immutable transition record, and notify reconciliation when the external and internal state cannot be matched.

## Integration contracts

Payment, KYC, messaging, storage, AI, and logistics implementations normalize provider-specific values into domain contracts. Provider references are stored for reconciliation but do not leak into client-facing domain APIs unless explicitly useful and safe.

## API evolution

Use additive changes within `/v1`. Deprecate fields/endpoints with documentation and a published timeline. Create `/v2` only for incompatible changes. Generate typed clients/contracts from the API schema where this avoids duplicated hand-maintained types.
