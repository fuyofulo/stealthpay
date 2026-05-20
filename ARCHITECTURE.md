# Stealthpay Architecture

Last updated: May 20, 2026

## Decision

Stealthpay is an infrastructure product. The production backend should not live inside the Next.js app.

The browser app is a merchant console and demo surface. It is not the product boundary.

The backend product boundary is the API:

```text
Integrators / Merchant Console / Scanner Agents
        |
        v
Stealthpay API Service
        |
        +-- Postgres
        +-- Webhook worker
        +-- Reconciliation / scanner worker
        +-- Umbra indexer / Solana RPC

Next.js Web App (`frontend`)
        |
        +-- wallet connect
        +-- Umbra wallet signing
        +-- demo merchant console
        +-- payer page
```

## Service Boundaries

### API Service

Owns:

- merchant identity
- SIWS verification
- API key auth
- payment-link CRUD
- payment-request generation for agents
- payment event ingestion
- webhook delivery requests
- idempotency and rate limits
- operational logs

Should run as a standalone Node service. The current first pass uses Node's built-in HTTP server to keep the extraction small and dependency-light. Fastify or Hono are both reasonable next steps once route behavior stabilizes; Fastify is the default recommendation here because it is boring, explicit, and good for infra APIs.

The API service should expose:

- `POST /v1/merchants`
- `GET/PATCH /v1/merchants/me`
- `POST/GET /v1/payment-links`
- `POST /v1/payment-sessions`
- `GET /v1/payment-sessions/:id`
- `POST /v1/payment-sessions/:id/attempts`
- `POST /v1/payment-requests`
- `GET /v1/payment-requests/:slug`
- `GET /v1/payment-links/:id`
- `POST /v1/payment-links/:id/cancel`
- `POST/GET /v1/events`
- `GET /v1/webhook-deliveries`
- `POST /v1/webhook-deliveries/:id/retry`
- internal indexer ingestion for referenced Umbra deposits

### Web App

Owns:

- wallet connection
- merchant console UI
- payer UI
- wallet signatures
- Umbra SDK calls that must happen in-browser
- local demo scanner if needed for judging

The web app should call the API service over HTTP. It should not own payment-link persistence or webhook delivery.

### Worker

Owns asynchronous infrastructure tasks:

- webhook retries
- indexer polling/subscriptions for one-time payment references
- reconciliation of indexed Umbra deposits into payment sessions
- scanner-agent ingestion
- idempotent event dedupe
- future scheduled jobs

For the hackathon, worker logic can start as a simple Node process. It should still be a separate process from the web UI.

## Current State

The repo now has shared API controllers under `packages/core/server/api/controllers/*`, a standalone router at `packages/core/server/api/router.ts`, and standalone process entrypoints under `services/api` and `services/worker`.

The Next.js route handlers under `frontend/app/api/v1/*` are now thin compatibility adapters for the demo. Treat them as temporary adapters, not the backend product boundary.

The web app can call the standalone API directly by setting `NEXT_PUBLIC_STEALTHPAY_API_URL`. If that env var is empty, it falls back to the temporary in-app `/api/v1` adapters.

`/v1/payment-requests` is the API/agent surface. It returns a structured Umbra payment request with the recipient wallet, USDC mint, Umbra program, and `optional_data_hex`. It does not yet return a raw unsigned Solana transaction because the current Umbra SDK flow generates payer-specific proof state and signs protocol transactions inside the payer runtime.

The reconciliation direction is now indexer-first. A payment link is only a distribution surface; each concrete payment attempt should create a short-lived `PaymentSession` with a fresh random public reference. The payer's Umbra deposit transaction mentions that reference. The indexer watches mainnet for those references, validates matching Umbra USDC deposits, and the reconciler maps the result back to the merchant/link/session. Claim-box scanning remains optional confirmation, not the default detection requirement. See [RECONCILIATION_ARCHITECTURE.md](./RECONCILIATION_ARCHITECTURE.md) for the product model and [COMPONENT_ARCHITECTURE.md](./COMPONENT_ARCHITECTURE.md) for component responsibilities.

The next backend step is to harden the standalone service with:

- request logging and request IDs
- idempotency keys for event ingestion
- rate limits
- payment-session reference generation
- indexer ingestion for referenced Umbra deposits
- reconciliation state machines
- deployment config for API and worker separately

## Why This Matters

An infrastructure product needs backend properties that are awkward inside Next.js route handlers:

- stable deploy lifecycle independent of frontend releases
- API-only deployment option
- request logging and metrics
- rate limiting
- idempotency keys
- webhook retry workers
- background reconciliation workers
- clean worker/API separation
- no accidental client/server coupling

Next.js is still useful for the merchant console and hackathon demo, but it should not be the long-term control plane.
