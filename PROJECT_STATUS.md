# Stealthpay Project Status

Last updated: May 20, 2026

## Current State

Stealthpay has pivoted from a creator-page proof into a trusted-backend payment infrastructure product.

The mainnet Umbra private payment path works end-to-end. Productization has started: the repo now has shared API controllers, a standalone API service entrypoint, a webhook/reconciliation worker entrypoint, a Yellowstone indexer entrypoint, real database models, merchant authentication, API keys, payment link records, payment sessions, webhook delivery, and a merchant console.

This project should now be treated as serious infra, even though the immediate target is a hackathon demo.

## Product Decision

We are using the **trusted backend** privacy model.

What that means:

- Stealthpay backend can store merchant payment records, link status, amounts, sender wallets, tx signatures, and webhook history.
- Stealthpay does not claim to hide merchant revenue from Stealthpay.
- Stealthpay does hide merchant recipient activity from public Solana observers by routing payments through Umbra.

Honest positioning:

> Stealthpay is Stripe-style payment infrastructure for private Solana payments. Umbra protects the public chain trail; Stealthpay provides links, APIs, events, and operational reliability.

## Validated

Mainnet validation is complete for the Umbra primitive:

- Umbra user registration.
- `CreatePublicStealthPoolDepositInputBuffer`.
- `DepositIntoStealthPoolFromPublicBalance`.
- Public-balance to receiver-claimable UTXO.
- UTXO discovery via scanner.
- Claim receiver-claimable UTXO into encrypted balance.
- Query encrypted balance.
- Withdraw encrypted balance to public USDC.

See [COST_ANALYSIS.md](./COST_ANALYSIS.md) for transaction references and measured costs.

## Devnet Status

Devnet is not a build target right now.

Historical issue:

- Umbra devnet rejected `CreatePublicStealthPoolDepositInputBuffer` with Anchor `InstructionFallbackNotFound`.
- The app moved to mainnet because mainnet recognizes the instruction and the full flow works.

Do not spend more time trying to make devnet work unless Umbra confirms the devnet program has been resynchronized with the SDK.

## Public Fallback Status

The old public dUSDC fallback was removed from the product direction.

Reason:

- A direct SPL transfer does not create an Umbra UTXO.
- It does not appear in the claimable inbox.
- It does not satisfy the privacy value prop.

Do not reintroduce a public transfer fallback into the main payment flow.

## Current Code Shape

Important existing pieces:

- `packages/core/lib/umbra.ts` — Umbra client, wallet signer adapter, registration/payment/scan/claim/withdraw helpers.
- `frontend/components/UmbraProvider.tsx` — Umbra client lifecycle in the browser.
- `frontend/components/WalletProvider.tsx` — wallet adapter/wallet-standard bridge.
- `packages/core/lib/siws.ts`, `packages/core/lib/siws-verify.ts` — Sign-In With Solana primitives.
- `packages/core/lib/api-keys.ts`, `packages/core/lib/api-auth.ts` — API key and bearer auth primitives.
- `packages/core/lib/link-id.ts` — 32-byte link ID for URLs and Umbra `optionalData`.
- `packages/core/lib/payment-request.ts` — agent-readable Umbra payment request formatter.
- `packages/core/lib/prisma.ts`, `database/prisma/schema.prisma` — database layer.
- `frontend/components/MerchantConsole.tsx` — merchant console for setup, API credentials, payment links, and webhook config.
- `packages/core/server/api/controllers/*` — shared API behavior for merchants, payment links, payment requests, events, and webhook deliveries.
- `packages/core/server/api/router.ts` — standalone route mount used by the API service.
- `services/api/index.ts` — standalone API process.
- `services/worker/index.ts` — webhook retry, expiry, and reconciliation worker process.
- `services/indexer/` — Rust Yellowstone indexer. It subscribes to Umbra program transactions, reconstructs account keys/logs/inner instructions/token deltas, matches active session references, and posts matched deposits to internal API reconciliation endpoints.
- `frontend/app/api/v1/*` — thin temporary Next.js adapters for the demo.

## What Is Still Needed

Primary build tasks are in [INFRA.md](./INFRA.md). The highest-priority items:

1. Harden the standalone API service with logging, request IDs, idempotency, and rate limits.
2. Keep Next.js as merchant console and payer UI.
3. Prove reference injection in the actual Umbra transaction. The session/reference API and Rust indexer exist, but we still need the on-chain transaction to mention the reference in the successful deposit transaction.
4. Soak-test the Rust Yellowstone worker against a real provider and add provider-specific replay/backfill if needed.
5. Keep claim-box scanning as an optional confirmation path, not the default detection requirement.
6. Add agent runtime/SDK helper that executes payment request JSON.
7. Demo script that proves signup -> link -> pay -> indexed event -> webhook.

## Main Risks

### Reference Injection

The payer flow now attempts to append a Memo instruction containing `stealthpay:<reference_pubkey>` before wallet signing and also passes the reference bytes through Umbra `optionalData`. This should let a Yellowstone stream subscribed to Umbra program transactions match active references from logs, while keeping the reference meaningless outside Stealthpay.

This still needs a real mainnet payment test. If the Umbra SDK rejects the mutated transaction shape, the frontend logs `stealthpay:reference-memo:inject:skipped` and the payment still falls back to signature callback verification.

Fallback path:

- payer posts the returned tx signature to the payment session,
- backend verifies the signature on-chain,
- scanner remains optional confirmation.

### Indexer Reliability

The backend does not need claim-box viewing rights for default detection if one-time references are included in payer transactions. The Rust worker now streams Umbra program transactions through Yellowstone and matches references locally, but it still needs a live mainnet provider test with real referenced deposits.

The current subscription is broad by design: `accountRequired = [UMBRA_PROGRAM_ID]`, then local filtering against active Stealthpay references. If Umbra volume becomes too high, production should shard by reference account keys where possible or use provider-specific filters/replay.

### Optional Scanner Reliability

Claim-box scanning is still valuable for receiver-side confirmation and dispute debugging. It requires merchant viewing capability, so it should be optional: browser scanner, merchant-run scanner, or explicit hosted reconciliation mode.

### Raw Unsigned Transactions

The API now returns an agent-readable `paymentRequest`, but not raw unsigned Solana transactions. The current Umbra public-balance receiver-claimable flow needs payer-side SDK execution because proof state and protocol transactions are generated and signed inside the payer runtime. This is still useful for agents that can run an Umbra-capable wallet runtime, but a true `base64_unsigned_transaction` export needs deeper SDK support or a controlled signer/prover adapter.

### Trusted Backend Messaging

The trusted-backend model is valid, but the copy must stay honest:

- private from public chain observers
- not private from Stealthpay backend

Do not write “Stealthpay cannot see your payments” unless the architecture changes.

### Mainnet Costs

Mainnet costs are acceptable for the demo but nonzero. Use small real USDC payments and keep payer wallets funded with both SOL and USDC.

### WebSocket / RPC Reliability

Use Helius/Triton/Quicknode or another reliable RPC. Public mainnet RPC is not sufficient for reliable Umbra flows.

## Demo Goal

The demo should show:

1. Merchant signs in.
2. Merchant creates a payment link.
3. Payer pays through Umbra.
4. Payment is detected.
5. Payment link status updates.
6. Webhook/event fires.
7. Merchant can claim/withdraw.
8. Solscan shows the payer deposit went to Umbra, not directly to the merchant wallet.

## Docs Status

Canonical docs after this cleanup:

- [PROJECT_VISION.md](./PROJECT_VISION.md) — product and architecture direction.
- [README.md](./README.md) — current overview and how to orient.
- [INFRA.md](./INFRA.md) — implementation task list.
- [RECONCILIATION_ARCHITECTURE.md](./RECONCILIATION_ARCHITECTURE.md) — indexer-first reconciliation design.
- [COMPONENT_ARCHITECTURE.md](./COMPONENT_ARCHITECTURE.md) — component-level build plan for API, payer flow, Yellowstone indexer, and workers.
- [PRIVACY_MODEL.md](./PRIVACY_MODEL.md) — privacy and trust model.
- [COST_ANALYSIS.md](./COST_ANALYSIS.md) — mainnet validation and cost analysis.

Historical devnet/fallback details should live only as short caveats, not as current build instructions.
