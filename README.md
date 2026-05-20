# Stealthpay

Stealthpay is trusted-backend payment infrastructure for private Solana USDC payments, built on Umbra Privacy.

Merchants create payment links through a dashboard or API. Payers open a link and pay through Umbra's receiver-claimable UTXO flow. Stealthpay records link status, payment metadata, API events, and webhook deliveries so the merchant gets a Stripe-like operating experience while public chain observers cannot reconstruct the merchant's income stream from the recipient wallet.

## Current Direction

This is now an **infra product**, not a consumer-only payment-page demo.

The backend is trusted infrastructure:

- Stealthpay may store payment link status, amount, payer wallet, tx signature, and webhook/event history.
- Stealthpay does not claim to hide merchant revenue from Stealthpay itself.
- Stealthpay does hide merchant revenue patterns from public on-chain observers by routing payments through Umbra.

Short privacy claim:

> Stealthpay hides recipient income from the public Solana ledger. Stealthpay's backend is trusted, similar to Stripe knowing merchant payments.

## Devnet Status

Devnet is the active build target. The LaserStream connection is verified, the stack boots against devnet defaults, and the next step is end-to-end devnet payment testing.

Mainnet validation notes remain in [COST_ANALYSIS.md](./COST_ANALYSIS.md) for historical reference and final launch comparison.

## Product Model

Stealthpay has two surfaces:

1. **Merchant console**
   - Sign in with Solana.
   - Register wallet with Umbra.
   - Create payment links.
   - View payment/link status.
   - Configure webhooks.
   - Claim/withdraw funds.

2. **API / infra layer**
   - Merchant signup.
   - API keys.
   - Payment link CRUD.
   - Agent-readable payment requests.
   - Payment events.
   - Webhook delivery and retry.
   - Optional scanner/agent for 24/7 reconciliation.

The hackathon demo should lead with the merchant console because it is visual and easy to judge, then show the API/webhook layer to make the product feel like serious payment infrastructure.

## Architecture

Current intended architecture:

```text
frontend
  - wallet connect
  - Umbra SDK calls that require wallet signing
  - ZK prover
  - merchant dashboard

Standalone API service
  - merchant signup
  - API keys
  - payment links
  - events
  - webhook deliveries

Worker process
  - webhook retries
  - reconciliation/scanner ingestion
  - future scheduled jobs

Postgres + Prisma
  - Merchant
  - PaymentLink
  - Event
  - WebhookDelivery

Umbra
  - receiver-claimable UTXOs
  - encrypted balances
  - relayer-backed claims
  - ZK proof-gated claim/withdraw flows
```

The `frontend/app/api/v1/*` routes are thin compatibility adapters for the demo. The backend product boundary is the standalone API service and worker. See [ARCHITECTURE.md](./ARCHITECTURE.md).

The source layout now reflects that boundary:

- `packages/core/server/api/controllers/*` owns API behavior.
- `packages/core/server/api/router.ts` mounts the controller routes for a standalone service.
- `services/api/index.ts` runs the standalone API process.
- `services/worker/index.ts` runs webhook retry jobs.
- `frontend/app/api/v1/*` remains as thin Next.js compatibility adapters for the demo.

## Repository Layout

```text
frontend/         Next.js merchant console and payer UI
services/api/     Standalone API process
services/worker/  Background worker process
services/runtime/ Shared service runtime helpers
packages/core/    Shared API controllers, Umbra helpers, auth, and product primitives
database/prisma/  Database schema
```

## Key Files

Umbra and wallet integration:

- `packages/core/lib/umbra.ts`
- `frontend/components/UmbraProvider.tsx`
- `frontend/components/WalletProvider.tsx`

Auth and API primitives:

- `packages/core/lib/siws.ts`
- `packages/core/lib/siws-verify.ts`
- `packages/core/lib/api-auth.ts`
- `packages/core/lib/api-keys.ts`
- `packages/core/lib/link-id.ts`
- `packages/core/lib/payment-request.ts`
- `packages/core/lib/prisma.ts`
- `database/prisma/schema.prisma`
- `packages/core/server/api/controllers/*`
- `packages/core/server/api/router.ts`
- `services/api/index.ts`
- `services/worker/index.ts`
- `services/indexer/` — Rust Yellowstone gRPC indexer for Umbra transaction matching

Product UI:

- `frontend/components/MerchantConsole.tsx`
- `frontend/components/CreatePageForm.tsx`
- `frontend/components/PayForm.tsx`
- `frontend/components/ClaimableInbox.tsx`
- `frontend/components/WithdrawForm.tsx`

Planning docs:

- [PROJECT_VISION.md](./PROJECT_VISION.md) — product direction and architecture intent
- [INFRA.md](./INFRA.md) — implementation task list for the infra build
- [RECONCILIATION_ARCHITECTURE.md](./RECONCILIATION_ARCHITECTURE.md) — indexer-first payment detection with one-time references
- [COMPONENT_ARCHITECTURE.md](./COMPONENT_ARCHITECTURE.md) — component-level design for the API, payer flow, Yellowstone indexer, reconciler, and workers
- [PRIVACY_MODEL.md](./PRIVACY_MODEL.md) — exact privacy claims and visibility table
- [PROJECT_STATUS.md](./PROJECT_STATUS.md) — current state and known risks
- [COST_ANALYSIS.md](./COST_ANALYSIS.md) — mainnet cost and transaction validation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — service boundaries for API, web, and workers

## Environment

Devnet is the supported target while we iterate.

```bash
# Devnet RPC
NEXT_PUBLIC_SOLANA_RPC_URL=https://devnet.helius-rpc.com/?api-key=YOUR_HELIUS_KEY
NEXT_PUBLIC_SOLANA_RPC_WS_URL=wss://devnet.helius-rpc.com/?api-key=YOUR_HELIUS_KEY
NEXT_PUBLIC_SOLANA_NETWORK=devnet

# Umbra devnet
NEXT_PUBLIC_UMBRA_PROGRAM_ID=DSuKkyqGVGgo4QtPABfxKJKygUDACbUhirnuv63mEpAJ
NEXT_PUBLIC_UMBRA_INDEXER_URL=https://utxo-indexer.api-devnet.umbraprivacy.com
NEXT_PUBLIC_UMBRA_RELAYER_URL=https://relayer.api-devnet.umbraprivacy.com

# Devnet USDC (dUSDC)
NEXT_PUBLIC_USDC_MINT=4oG4sjmopf5MzvTHLE8rpVJ2uyczxfsw2K84SUTpNDx7

# Database
DATABASE_URL=postgresql://stealthpay:stealthpay@127.0.0.1:55432/stealthpay?schema=public

# Standalone API / web split
NEXT_PUBLIC_STEALTHPAY_API_URL=http://localhost:4000
STEALTHPAY_WEB_ORIGIN=http://localhost:3000
STEALTHPAY_API_ORIGIN=http://localhost:4000
STEALTHPAY_API_CORS_ORIGIN=http://localhost:3000

# Rust LaserStream indexer
LASERSTREAM_URL=https://laserstream-devnet-ewr.helius-rpc.com
LASERSTREAM_TOKEN=
LASERSTREAM_COMMITMENT=confirmed
LASERSTREAM_FROM_SLOT=
INDEXER_ACTIVE_REFERENCE_REFRESH_MS=10000
STEALTHPAY_INTERNAL_TOKEN=
```

Use a paid or reliable free-tier RPC provider. Umbra flows depend on enough HTTP/WSS reliability for proof and MPC callback tracking. Public Solana RPC is not reliable enough for the demo.

## Commands

```bash
pnpm install
make start

# Or run processes separately:
make db-push
make web-dev
make api-dev
make worker-dev
make indexer-dev

# Checks:
pnpm typecheck
pnpm lint
pnpm indexer:check
pnpm build
make smoke-payment-sessions
```

`make indexer-dev` expects the standalone API to be reachable at `CONTROL_PLANE_API_URL`/`STEALTHPAY_API_ORIGIN` so it can fetch active references and post matched deposits. The worker uses `LASERSTREAM_URL` and `LASERSTREAM_TOKEN`. Without either value, it exits cleanly after printing disabled-mode startup logs.

## Demo Target

The end-to-end demo should show:

1. Merchant signs in and has an Umbra-ready wallet.
2. Merchant creates a payment link.
3. Payer opens the link and pays real USDC through Umbra.
4. Stealthpay creates a payment session and records the payer's submitted signatures.
5. Webhook/event is created.
6. LaserStream/indexer reconciliation moves the session to paid once the referenced Umbra deposit is verified.
7. Merchant scans/claims/withdraws as an optional receiver-side confirmation path.
8. Solscan view shows the public observer cannot directly see an inbound payment stream to the merchant wallet.

The agent/API demo should show:

1. Merchant calls `POST /v1/payment-requests`.
2. API returns both a browser `paymentLink` and agent-readable `paymentRequest`.
3. `paymentRequest.protocol` includes the Umbra flow, mint, destination wallet, and `optional_data_hex`.
4. `paymentRequest.agent.unsigned_transaction.available` is currently `false` because the Umbra SDK still needs payer-side proof generation and wallet signing inside the payer runtime.

## Reconciliation Direction

Payment detection should be indexer-first. Every concrete payment attempt gets a fresh random public reference generated by Stealthpay. The payer's Umbra deposit transaction mentions that reference, the Rust LaserStream indexer watches Umbra program transactions on devnet, and Stealthpay maps the reference back to the merchant payment session through internal reconciliation APIs. The background worker also verifies submitted payer signatures from RPC as a recovery path if the live stream misses a transaction.

Claim-box scanning remains an optional confirmation path, not the default requirement. See [RECONCILIATION_ARCHITECTURE.md](./RECONCILIATION_ARCHITECTURE.md) for the product model and [COMPONENT_ARCHITECTURE.md](./COMPONENT_ARCHITECTURE.md) for the build plan.

## Non-Goals For This Hackathon

- Multi-asset support.
- Fiat ramps.
- Subscriptions.
- Invoicing PDF generation.
- Tax exports.
- Hiding payment history from Stealthpay's own trusted backend.
- Devnet is the current build target; mainnet notes remain in COST_ANALYSIS for launch comparison.

## Build Next

Read [INFRA.md](./INFRA.md) and execute the tasks in order. The important next layer is:

1. Harden standalone API logging, idempotency, and rate limits.
2. Devnet LaserStream provider soak test for reference memo/optional-data detection.
3. Agent runtime/SDK helper that executes `paymentRequest` objects.
4. Webhook delivery and retry worker hardening.
