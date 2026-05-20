# Project Vision

> Status: vision document, not a plan or spec. Captures *what* we're building and *why*. The *how* is decided separately.

> Frame: what currently exists in this repo is a **proof**, not the product. It exists to confirm Umbra's private payment flow works end-to-end on mainnet. The validated pieces of the proof (Umbra integration, wallet signer adapter, registration flow, claim/withdraw flow) will be carried forward into the real product. The packaging — Next.js monolith with file-system storage and inline API routes — will not.

---

## What we are building

A trusted-backend privacy-payments infrastructure system on Solana, built on **Umbra Privacy** as the underlying cryptographic primitive.

The recipient or merchant publishes a shareable payment link or QR code. Anyone who pays them routes the payment through Umbra's protocol — receiver-claimable UTXO + encrypted balance + ZK-proof-gated claim — such that public observers on Solana cannot directly reconstruct the recipient's inbound payment stream from the recipient wallet.

Stealthpay is intentionally a **trusted backend** in the first version. It may store payment link status, amounts, sender wallets, transaction signatures, webhook events, and merchant-visible payment history. This is a Stripe-style operational tradeoff: Umbra protects the public chain trail; Stealthpay provides links, APIs, event history, webhooks, and reliability.

The product is the **service layer that sits between Umbra and a real user** — merchant identity, payment link storage, auth, API keys, webhook delivery, merchant-readable payment history, and orchestration logic that turns the SDK primitives into a usable workflow.

---

## What we are not building

- A consumer-only Next.js template stitched together from shadcn components and JSON file storage. That was the proof. It is not the product.
- A bare wrapper over the Umbra SDK that just exposes the protocol surface directly. The product's value is in the workflow, identity, durability, and recipient experience around the protocol — not the protocol itself.
- A speculative or trading product. There is no order book, no yield, no lending, no betting. The product moves payments and stores receipts.
- A zero-knowledge backend where Stealthpay cannot see merchant payment events. That can be a later privacy mode, but it is not the first build.

---

## The problem

Solana Pay launched without recipient privacy. When an independent worker, indie creator, SMB, or charity accepts USDC payments on Solana to a public wallet, the address's incoming transfers are publicly summable. Anyone with the address can infer total income, enumerate payers, and reconstruct payment cadence. For some recipients this is a financial visibility problem; for others it is a competitive one; for some it is a safety problem.

Umbra Privacy ships the cryptographic primitive that fixes the public-chain visibility problem on Solana. No Stripe-like infrastructure layer yet wraps Umbra in a workflow that a merchant can use through payment links, API keys, dashboard state, and webhooks. We do.

---

## Who it is for

**Recipient / merchant side:** independent professionals, open-source maintainers, indie creators, charity organizers, small businesses, and technical merchants who want API-driven Solana payment links. The shared property is that their income, payer list, or transaction cadence has competitive, personal, or safety consequences if public on chain.

**Payer side:** anyone with a Solana wallet and USDC. No account creation, no recipient-specific onboarding. They open a link, connect a wallet, choose an amount, pay.

---

## The three flows

1. **Merchant onboarding.** Sign in with Solana, register the wallet with Umbra (one-time), create a merchant record, receive an API key and webhook secret, and configure a payment page/link.

2. **Payer payment.** Open a merchant payment link, connect a wallet, choose or confirm an amount, pay. The system creates an Umbra receiver-claimable UTXO with a link ID in encrypted `optionalData`. Public chain observers see a deposit into Umbra, not a direct transfer to the merchant wallet.

3. **Merchant lifecycle.** The merchant sees link/payment status in Stealthpay, receives webhooks, scans/claims inbound UTXOs into Umbra's encrypted balance, and withdraws to a public wallet on their own schedule. The public ledger does not expose the merchant's inbound payment stream; Stealthpay backend stores the operational payment history under the trusted-backend model.

---

## Architectural intent

This is the part the proof got wrong, and the part that the real product must get right.

**Separation of concerns.** The system is a backend service plus a thinner client. The backend owns merchant identity and storage, SIWS authentication, API keys, payment links, persistent payment/event history, webhook delivery, and any orchestration that does not require private key material. The frontend owns wallet integration, the parts of the Umbra SDK that must run client-side by Umbra's threat model (ZK prover, wallet signing, viewing-key derivation), and rendering.

**Real database.** Postgres with migrations and a typed ORM. Not file-system JSON. Merchant records, payment links, link status, payment events, webhook delivery attempts, and audit logs all live in the database.

**Process boundary.** The API runs as its own service with its own deploy lifecycle. The Next.js app is the merchant console and payer UI, not the backend product boundary. For local demo convenience, Next route handlers may proxy or adapt to the API, but they should not own core payment-link, webhook, or event logic. Observability, rate-limiting, secret management, workers, and horizontal scalability belong to the backend service layer.

**Reusable Umbra integration.** The validated proof pieces — the wallet-standard signer adapter, the Umbra client lifecycle, the registration polling logic, the deposit/claim/withdraw flows — are correct and stay. They get ported into the real architecture, not rewritten from scratch. The protocol surface to Umbra is settled.

---

## What "done" looks like

A live mainnet deployment where a judge can:

1. Sign in as a merchant and create a payment link in under two minutes.
2. Open the shareable link on a phone, pay with real USDC, and see the transaction land.
3. View the merchant dashboard and see the link move to paid.
4. See a webhook/event record for the payment.
5. View the block explorer and see that the payer's transaction deposits into Umbra rather than directly into the merchant wallet.
6. Watch the merchant claim and withdraw.

And underneath it, a backend that a serious backend engineer would not be embarrassed to be shown — proper API, proper database, proper auth, proper logging, and a clear trusted-backend privacy model.

---

## What carries forward from the proof

The validated pieces, by file path in the current proof codebase:

- `packages/core/lib/umbra.ts` — Umbra client initialization, wallet-standard signer adapter, registration polling.
- `packages/core/lib/solana.ts` — network and protocol configuration.
- `packages/core/lib/siws.ts`, `packages/core/lib/siws-verify.ts` — Sign-In With Solana auth.
- `frontend/components/UmbraProvider.tsx` — Umbra client session lifecycle.
- Flow logic in `frontend/components/CreatePageForm.tsx` and `frontend/components/PayForm.tsx` — the orchestration sequences are correct, even if the surrounding UI shell will be rebuilt.

The Umbra-side API contracts are settled. The mainnet validation is complete (see `COST_ANALYSIS.md` for transaction signatures across the full flow).

The reconciliation architecture is documented in `RECONCILIATION_ARCHITECTURE.md`: payment links create one-time payment sessions with random public references, the indexer detects referenced Umbra deposits, and claim-box scanning is optional confirmation rather than the default requirement.

---

## What is explicitly out of scope

Not in the first version, even if the architecture should accommodate adding them later:

- Multi-asset support beyond USDC.
- Recurring or subscription payments.
- Invoicing or formal receipts.
- Fiat off-ramp integration.
- Tax-side exports.
- Multi-recipient pages, group payment pages, or pooled funds.
- A zero-knowledge merchant dashboard where Stealthpay cannot read event history.
- Self-hosted merchant reconciliation agents as the only supported path. They may be added later, but the first version optimizes for ease of use.

---

## Open questions

These are decisions, not vision. Listed here because they shape the architecture and need to be settled before serious implementation begins, not after.

- **Backend framework.** Node is the lowest-friction continuation of the current TypeScript surface. Fastify is the default recommendation for the standalone API unless we discover a reason to use Hono/Nest.
- **Deployment shape.** Split deployment: Vercel or similar for the web app, a separate API host for the backend service, managed Postgres, and a worker process.
- **Worker shape.** The worker is required for webhook retries and production reconciliation. The hackathon version can be a simple Node process.
- **Public API or not.** Whether the backend exposes a documented public API for other developers, or remains private to our own frontend.

These are listed in approximate order of how much they cascade into other decisions.

---

## How to read this document

This is a vision, not a plan. It does not enumerate hours, files, or sprint boundaries. The intent is that any engineer or agent reading this knows what the product is supposed to be and what shape the system is supposed to have, before they touch a line of code. The actual build plan, file structure, schemas, and API surface are decided in a separate document downstream of this one.
