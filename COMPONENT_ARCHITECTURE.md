# Stealthpay Component Architecture

Last updated: May 20, 2026

This document turns `RECONCILIATION_ARCHITECTURE.md` into component-level design for implementation.

## System Shape

```text
frontend/
  Merchant console
  Payer checkout
  Wallet signing
  Umbra SDK execution

services/api/
  REST API
  Merchant auth
  Payment links
  Payment sessions
  Events
  Webhooks

services/indexer/
  Yellowstone gRPC stream
  Active reference subscriptions
  Transaction validation
  Indexed deposit writes

services/worker/
  Reconciliation jobs
  Webhook retries
  Expiry sweeps
  Backfills

packages/core/
  Shared DB client
  API controllers
  Reconciliation logic
  Transaction parsing helpers
  Webhook helpers

database/prisma/
  Merchant
  PaymentLink
  PaymentSession
  IndexedUmbraDeposit
  Event
  WebhookDelivery
```

The product boundary is not Next.js. The product boundary is:

```text
API + database + Yellowstone indexer + reconciler + webhook delivery
```

## Core Flow

```text
1. Merchant creates PaymentLink.
2. Payer opens link and chooses amount.
3. API creates PaymentSession with fresh random reference_pubkey.
4. Payer signs Umbra deposit transaction that mentions reference_pubkey.
5. Yellowstone indexer sees the transaction.
6. Indexer validates it is a successful Umbra USDC deposit.
7. Reconciler maps reference_pubkey -> PaymentSession -> PaymentLink -> Merchant.
8. API marks session succeeded and updates link counters.
9. Event is created.
10. Webhook worker delivers payment.succeeded.
```

Claim-box scanning is optional confirmation, not default detection.

## Component 1: API Service

### Responsibilities

- Merchant signup and API-key auth.
- Payment link CRUD.
- Payment session creation.
- Payer payment-attempt callbacks.
- Public payment request JSON for agents.
- Merchant event history.
- Webhook configuration.
- Internal ingestion endpoints for indexer observations, if the indexer runs as a separate process.

### Public API

Merchant-authenticated:

```text
POST /v1/payment-links
GET  /v1/payment-links
GET  /v1/payment-links/:id
POST /v1/payment-links/:id/cancel
GET  /v1/events
GET  /v1/webhook-deliveries
POST /v1/webhook-deliveries/:id/retry
```

Payer/session APIs:

```text
POST /v1/payment-sessions
GET  /v1/payment-sessions/:id
POST /v1/payment-sessions/:id/attempts
```

Internal APIs, if the indexer is deployed separately:

```text
GET  /internal/indexer/active-references
POST /internal/indexer/umbra-deposits
```

Internal routes must use a separate service token, not merchant API keys.

### Payment Session Creation

`POST /v1/payment-sessions`

Input:

```json
{
  "slug": "pay_acme",
  "amount": "5000000"
}
```

Rules:

- Link must exist.
- Link status must allow payment.
- Link `expiresAt` must be in the future or null.
- If link has fixed amount, session amount must equal it.
- If link has `maxSuccessfulPayments`, current successful count must be lower.
- Create a fresh random Solana public key as `referencePubkey`.
- Session expiry should default to 15 minutes.

Output:

```json
{
  "paymentSession": {
    "id": "01J...",
    "payment_link_id": "01J...",
    "reference_pubkey": "8x9K...",
    "amount": "5000000",
    "expires_at": "2026-05-20T02:40:00.000Z",
    "status": "created"
  },
  "paymentRequest": {
    "protocol": {
      "flow": "public_balance_to_receiver_claimable_utxo",
      "destination_address": "merchant wallet",
      "mint": "USDC mint",
      "amount": "5000000",
      "reference_pubkey": "8x9K...",
      "optional_data_hex": "..."
    }
  }
}
```

### Payment Attempt Callback

`POST /v1/payment-sessions/:id/attempts`

Purpose: fast UX and fallback if reference injection/indexing has latency.

Input:

```json
{
  "payer_wallet": "payer pubkey",
  "signatures": ["..."],
  "amount": "5000000"
}
```

Rules:

- Session must exist.
- Store attempt idempotently.
- Do not mark succeeded from callback alone.
- Move session from `created` to `submitted` if appropriate.
- Reconciler must still verify transaction on-chain.

## Component 2: Frontend

### Merchant Console

Responsibilities:

- Wallet connection.
- Umbra registration.
- Merchant signup.
- Payment link creation.
- Link/session status display.
- Webhook setup.
- Event list.

The console should make expiry visible:

```text
Reusable link
One-time link
Expires at
Max successful payments
Successful payment count
```

### Payer Checkout

Responsibilities:

- Fetch public link by slug.
- Let payer choose amount when link is open amount.
- Call `POST /v1/payment-sessions` when payer is ready to pay, not on page load.
- Execute Umbra SDK payment using session data.
- Ensure the transaction mentions `reference_pubkey`.
- Post returned signatures to `POST /v1/payment-sessions/:id/attempts`.
- Show submitted status while indexer confirms.

### Reference Injection

This is the first technical spike.

The payer's actual Umbra deposit transaction must mention the session reference.

Preferred approaches:

1. Use an Umbra SDK-supported option if available.
2. Inject a Memo instruction with `stealthpay:<reference_pubkey>` before wallet signing. The current implementation attempts this in the wallet signer wrapper and logs `stealthpay:reference-memo:injected` or `stealthpay:reference-memo:inject:skipped`.
3. Add `reference_pubkey` as a read-only non-signer remaining account to the Umbra deposit instruction if the program accepts remaining accounts.
4. Fallback: rely on payer callback signature and backend verification, while keeping indexer detection on Umbra program transactions.

We must test this on mainnet with a tiny payment before building the rest of the indexer.

## Component 3: Yellowstone Indexer

### Why Yellowstone

Yellowstone gRPC gives low-latency Solana transaction streaming with server-side filters. Providers such as Helius/LaserStream expose Yellowstone-compatible streams with transaction filters including account includes/required accounts, plus production features such as replay/failover depending on provider.

References:

- Solana `logsSubscribe` can watch transactions mentioning one address, but that does not scale to many active references: https://solana.com/docs/rpc/websocket/logssubscribe
- Helius Yellowstone/LaserStream supports transaction streaming and filtering: https://www.helius.dev/docs/grpc
- Helius LaserStream is Yellowstone-compatible and supports large account include sets, subject to plan/provider limits: https://www.helius.dev/docs/laserstream

### Responsibilities

- Maintain a live set of active `referencePubkey`s.
- Subscribe to Yellowstone transaction updates.
- Filter for transactions that mention both:
  - Umbra program, and
  - one of our active references.
- Decode transaction signatures, account keys, logs, metadata, and token balance changes.
- Validate successful Umbra USDC deposit.
- Upsert `IndexedUmbraDeposit`.
- Notify or invoke reconciler.

### Subscription Strategy

Current Rust worker filter:

```text
transactions:
  stealthpayPayments:
    vote: false
    failed: false
    accountRequired:
      - UMBRA_PROGRAM_ID
```

The worker then filters locally against active references found in account keys, Memo text, logs, or raw instruction data. This is the correct MVP shape because the reference currently appears as memo/optional data, not necessarily as an account key.

Future provider/sharding strategy:

```text
Option A:
  subscribe to accountRequired: [UMBRA_PROGRAM_ID]
  filter active references in process

Option B:
  shard active references across streams
  accountInclude: [reference batch]
  validate Umbra program in process
```

MVP uses Option A. Production should use Option B only if the transaction actually carries references as account keys, or a provider-specific log/data filter if available.

### Active Reference Management

The indexer needs a local cache:

```text
reference_pubkey -> payment_session_id
```

Refresh strategy:

- Load active references on startup.
- Poll API/DB every 5-15 seconds for new sessions and expired sessions.
- Remove sessions after success, expiry, or a retention window.
- Shard streams if active reference count exceeds provider filter limits.

Active statuses:

```text
created
submitted
indexed
```

Do not keep `succeeded`, `expired`, `failed`, or old `needs_review` sessions in the hot filter set.

### Transaction Validation

For every Yellowstone transaction update:

1. Ignore failed transactions.
2. Extract signature.
3. Extract account keys and loaded address table keys.
4. Find active reference keys in the transaction.
5. Require Umbra program ID is mentioned/invoked.
6. Require logs/instructions indicate the public-balance receiver-claimable deposit path.
7. Parse token balance changes.
8. Require configured USDC mint.
9. Derive payer wallet:
   - fee payer first,
   - otherwise signer,
   - otherwise token authority if available.
10. Derive amount from token balance delta.
11. Write one `IndexedUmbraDeposit` per `(referencePubkey, signature)`.

Important: one transaction could mention multiple references. Treat each matched reference independently but dedupe by unique `(referencePubkey, signature)`.

### Backfill And Recovery

The indexer must not lose payments during reconnects.

State:

```text
last_seen_slot
last_finalized_slot
stream_connection_id
```

Recovery:

- On restart, load active references.
- For each active reference, backfill recent signatures with `getSignaturesForAddress` or provider replay.
- If provider supports LaserStream historical replay, use replay from last seen slot.
- Re-run validation idempotently.

Delivery ordering is not guaranteed across all providers, so database writes and reconciliation must be idempotent.

## Component 4: Reconciler

### Responsibilities

- Convert indexed deposits into payment state.
- Enforce expiry and amount rules.
- Update payment link counters.
- Create events.
- Queue webhooks.

### State Machine

PaymentSession:

```text
created
  -> submitted      payer callback received
  -> indexed        matching tx seen but validation pending/retryable
  -> succeeded      valid Umbra USDC deposit matched
  -> late           valid tx but after session/link expiry
  -> needs_review   amount mismatch, duplicate, unexpected state
  -> expired        no valid payment before session expiry
  -> failed         unrecoverable invalid attempt
```

PaymentLink:

```text
active
  -> cancelled
  -> expired
  -> paid           only when max_successful_payments is reached
```

Reusable links can remain `active` while many sessions succeed.

### Reconciliation Rules

Inside a database transaction:

1. Lock `PaymentSession` by reference.
2. Lock associated `PaymentLink`.
3. If session already terminal, return idempotently.
4. Check link status and expiry.
5. Check session expiry using transaction block time.
6. Check amount rule.
7. Update session.
8. Increment `PaymentLink.successfulPaymentCount` if success.
9. If count reaches `maxSuccessfulPayments`, set link status to `paid`.
10. Create `Event`.
11. Commit.
12. Queue webhook after commit.

Late payments should not be hidden. Emit:

```text
payment.late
```

Amount mismatch should emit:

```text
payment.underpaid
payment.overpaid
payment.needs_review
```

## Component 5: Database

### Required Models

```text
PaymentLink
PaymentSession
PaymentAttempt
IndexedUmbraDeposit
Event
WebhookDelivery
```

Amounts must be serialized as strings at the API boundary and stored as `NUMERIC(78, 0)` / Prisma `Decimal` in Postgres. Solana token amounts are unsigned 64-bit integers; a signed database `BIGINT` is not a general-purpose token amount type.

### PaymentLink Additions

```text
status: active | paid | expired | cancelled
maxSuccessfulPayments Int?
successfulPaymentCount Int @default(0)
expiresAt DateTime?
```

Current `pending` status should be migrated conceptually to `active` for reusable links. If keeping `pending` short-term, define it as equivalent to `active`.

### PaymentSession

```text
id String @id
merchantId String
paymentLinkId String
referencePubkey String @unique
amountBaseUnits Decimal? @db.Decimal(78, 0)
expiresAt DateTime
status String
payerWallet String?
indexedTxSig String?
indexedAmountBaseUnits Decimal? @db.Decimal(78, 0)
indexedMint String?
indexedAt DateTime?
createdAt DateTime @default(now())
updatedAt DateTime @updatedAt
```

Indexes:

```text
referencePubkey unique
[paymentLinkId, createdAt desc]
[status, expiresAt]
[merchantId, createdAt desc]
```

### PaymentAttempt

```text
id String @id
paymentSessionId String
payerWallet String?
signatures Json
amountBaseUnits Decimal? @db.Decimal(78, 0)
rawPayload Json
createdAt DateTime @default(now())
```

### IndexedUmbraDeposit

```text
id String @id
referencePubkey String
paymentSessionId String?
signature String
slot BigInt
blockTime DateTime?
payerWallet String?
umbraProgramId String
mint String?
amountBaseUnits Decimal? @db.Decimal(78, 0)
validationStatus String
rawTransaction Json
createdAt DateTime @default(now())
```

Unique:

```text
[referencePubkey, signature]
```

## Component 6: Webhooks And Events

Events should be append-only.

Core event types:

```text
payment.session.created
payment.submitted
payment.indexed
payment.succeeded
payment.late
payment.underpaid
payment.overpaid
payment.needs_review
payment.expired
```

Webhook payload should include:

```json
{
  "type": "payment.succeeded",
  "merchant_id": "...",
  "payment_link_id": "...",
  "payment_session_id": "...",
  "reference_pubkey": "...",
  "amount": "5000000",
  "mint": "EPjFW...",
  "payer_wallet": "...",
  "tx_signature": "...",
  "status": "succeeded",
  "created_at": "..."
}
```

Use existing Stripe-style HMAC signature headers.

## Component 7: Expiry Engine

Expiry is enforced off-chain.

Worker job:

```text
every 30 seconds:
  expire PaymentSession rows where expiresAt < now and status in created/submitted
  expire PaymentLink rows where expiresAt < now and status active
  emit payment.expired/link.expired events when useful
```

If a late transaction lands after expiry:

```text
session -> late
event -> payment.late
merchant decides whether to honor/refund/manually accept
```

## Component 8: Optional Umbra Scanner

This is not required for default indexer-first detection.

Use cases:

- Confirm indexed deposits became merchant-claimable UTXOs.
- Debug disputes.
- Support privacy-max mode with no public reference in the future.
- Display claimable inbox.

Modes:

```text
browser scanner
merchant-run scanner
hosted scanner with explicit viewing permission
```

## Implementation Phases

### Phase 0: Reference Injection Spike

Goal: prove a real Umbra deposit transaction can mention a random reference.

Steps:

1. Generate random reference public key.
2. Create tiny Umbra payment.
3. Inject reference into the actual deposit transaction.
4. Confirm tx lands.
5. Fetch tx and verify `accountKeys` includes reference.
6. Verify payment still appears in claimable inbox.

Do not build the full indexer before this succeeds.

### Phase 1: Data Model And APIs

- Add `PaymentSession`.
- Add `PaymentAttempt`.
- Add `IndexedUmbraDeposit`.
- Add `POST /v1/payment-sessions`.
- Add `POST /v1/payment-sessions/:id/attempts`.
- Add merchant list/detail views for sessions.

### Phase 2: Payer Flow

- Create session when payer clicks pay.
- Pass reference into Umbra transaction path.
- Post signatures after payment.
- Show "submitted, waiting for confirmation" state.

### Phase 3: Yellowstone Indexer MVP

- Rust crate added at `services/indexer`.
- Connects to Yellowstone/LaserStream through `yellowstone-grpc-client`.
- Subscribes to Umbra program transactions.
- Parses signatures, full account keys including ALT-loaded keys, top-level and inner instructions, logs, memos, and token balance deltas.
- Posts matched deposits to `/internal/indexer/umbra-deposits`.
- API reconciliation writes `IndexedUmbraDeposit`, updates sessions, emits events, and queues webhooks.

### Phase 4: Reconciler And Webhooks

- Implement state machine.
- Create events.
- Deliver webhooks.
- Add idempotency.

### Phase 5: Reliability

- Backfill after reconnect.
- Stream health metrics.
- Dead-letter invalid transactions.
- Admin/debug endpoints.
- Provider-specific sharding and replay.

## Operational Requirements

Environment:

```text
YELLOWSTONE_GRPC_URL
YELLOWSTONE_GRPC_TOKEN
YELLOWSTONE_COMMITMENT=confirmed
INDEXER_ACTIVE_REFERENCE_REFRESH_MS=10000
PAYMENT_SESSION_TTL_SECONDS=900
```

Metrics:

```text
active_references
yellowstone_connected
yellowstone_reconnects_total
indexed_transactions_total
indexed_transactions_invalid_total
reconciliation_success_total
reconciliation_late_total
webhook_delivery_success_total
webhook_delivery_failure_total
session_expiry_total
```

Logs:

```text
reference_pubkey
payment_session_id
payment_link_id
merchant_id
signature
slot
validation_status
state_transition
```

Never log API keys, webhook secrets, wallet signatures, or Umbra seed material.

## Development Order

1. Reference injection spike.
2. PaymentSession schema and APIs.
3. Payer flow creates sessions and reports attempts.
4. Minimal indexer with Umbra-program subscription.
5. Validation parser.
6. Reconciler state machine.
7. Webhook payloads.
8. Expiry sweeper.
9. Merchant console session/event views.
