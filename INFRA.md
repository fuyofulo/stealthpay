# Stealthpay Infra Build Spec

> **Single source of truth for the infra build.** This document turns the validated Umbra proof into a trusted-backend payment infrastructure product.

Stealthpay is a multi-tenant **privacy-payments infrastructure** product. Integrators sign up with a Solana wallet, get an API key, mint payment links via REST, and receive webhooks when payments land. The cryptography (Umbra SDK, master seed, ZK proofs) is already wired through `packages/core/lib/umbra.ts` and the existing UI.

Architecture correction, May 20: the backend product boundary is a standalone API service, not Next.js route handlers. The current `frontend/app/api/v1/*` routes are useful as demo adapters, but backend logic should live in `packages/core/server/api/*` and run through the standalone API service plus worker. Next.js remains the merchant console and payer UI.

## Privacy model for this build

This build uses the **trusted backend** model.

Stealthpay backend may store:

- merchant identity
- payment links
- expected amount/customer metadata
- paid status
- sender wallet
- deposit transaction signature
- event and webhook history

Stealthpay does **not** claim to hide merchant payment history from Stealthpay itself. The privacy promise is that public chain observers cannot reconstruct the merchant's recipient-side income stream from the merchant wallet. See `PRIVACY_MODEL.md` before changing schemas or event payloads.

## Reconciliation model for this build

Payment detection is now **indexer-first with one-time random public references**.

Do not make claim-box viewing rights the default requirement. A payment link is a distribution surface. Each concrete payment attempt creates a short-lived payment session with a fresh random Solana reference public key. The payer's Umbra deposit transaction must mention that reference. The indexer watches mainnet for those references, validates matching Umbra USDC deposits, and maps the random reference back to the merchant payment session.

Claim-box scanning remains optional for receiver-side confirmation and disputes.

Canonical design: `RECONCILIATION_ARCHITECTURE.md`.
Component build plan: `COMPONENT_ARCHITECTURE.md`.

---

## Stack

- Next.js 14 App Router (existing)
- Standalone Node API service (target; Fastify recommended)
- Worker process for webhooks and reconciliation (target)
- **Prisma 6 + Postgres** (newly added — schema in `database/prisma/schema.prisma`)
- TailwindCSS + shadcn-style components (existing)
- `@solana/wallet-adapter-react` (existing)
- `@umbra-privacy/sdk` + `@umbra-privacy/web-zk-prover` (existing)

---

## Already-built primitives — use these, don't reinvent

| File | Exports | Purpose |
|---|---|---|
| `database/prisma/schema.prisma` | `Merchant`, `PaymentLink`, `Event`, `WebhookDelivery` | Postgres schema. **Locked** — coordinate before changing. |
| `packages/core/lib/prisma.ts` | `prisma` (PrismaClient singleton) | Use `import { prisma } from "@/lib/prisma";` from the web app or relative imports from services. |
| `packages/core/lib/api-keys.ts` | `generateApiKey()` `hashApiKey()` `generateWebhookSecret()` | `sk_live_<base58>` keys + `whsec_<base58>` webhook secrets. |
| `packages/core/lib/link-id.ts` | `generateLinkId()` `linkIdFromHex()` `linkIdHexFromBytes()` | 32-byte payment-link ID (16B ULID + 16B random). `bytes` for Umbra `optionalData`, `hex` for URLs. |
| `packages/core/lib/payment-request.ts` | `formatPaymentRequest(...)` | Agent-readable Umbra payment request JSON. |
| `packages/core/lib/api-auth.ts` | `requireMerchant(req)` `withMerchant(req, handler)` `ApiAuthError` | Bearer-token middleware. **Now async** — Prisma is async. |
| `packages/core/lib/siws.ts`, `packages/core/lib/siws-verify.ts` | `signSiwsProof(...)` `verifySiwsProof(...)` | Domain-scoped JSON SIWS proofs. Used for merchant signup. |
| `packages/core/lib/umbra.ts` | `createReceiverClaimablePayment(...)` `scanClaimableUtxos(...)` `claimReceiverClaimableUtxos(...)` | Umbra SDK wrapper. Current browser flow caches the Umbra master seed in `localStorage` to reduce repeated wallet prompts; treat this as a hackathon UX/security tradeoff, not a server-side custody model. |
| `frontend/components/WalletProvider.tsx` | `useWallet()` returning `{ wallet, account, address, walletName, openModal, disconnect }` | wallet-adapter-react bridged to wallet-standard for Umbra. |
| `frontend/components/UmbraProvider.tsx` | `useUmbraClient()` `useEagerUmbra()` | Eagerly derives master seed on connect, caches client. |
| `frontend/components/MerchantConsole.tsx` | Merchant dashboard for setup, API credentials, payment links, and webhook config. |
| `packages/core/server/api/controllers/*` | Shared backend controller logic for merchants, payment links, events, and webhook deliveries. |
| `packages/core/server/api/payment-link-records.ts` | `createPaymentLinkRecord(...)` | Shared payment-link record creation for link and request endpoints. |
| `packages/core/server/api/router.ts` | Standalone API router. Accepts `/v1/*` and `/api/v1/*` paths. |
| `services/api/index.ts` | Standalone Node API service entrypoint. |
| `services/worker/index.ts` | Webhook retry worker entrypoint. |

---

## Target Runtime Layout

```text
frontend
  Next.js merchant console and payer pages

services/api
  Standalone REST API
  Owns auth, payment links, events, webhooks, and API responses

services/worker
  Webhook retries
  Reconciliation/scanner jobs

packages/core
  Shared business logic: merchants, links, events, webhooks

database/prisma
  Shared database schema and generated client
```

This repo is now split around those top-level boundaries. Keep new backend logic in `packages/core/server/api/*` first, then expose it from the standalone API service and, only when useful for the demo, from a thin Next adapter.

---

## Setup before writing code

1. **Postgres URL** — local Docker Postgres uses:
   ```
   DATABASE_URL=postgresql://stealthpay:stealthpay@127.0.0.1:55432/stealthpay?schema=public
   ```
   Production should supply its own managed Postgres URL. Format:
   ```
   DATABASE_URL=postgresql://user:pass@host:5432/dbname?sslmode=require
   ```
   If they don't have one, point them at https://neon.tech (serverless Postgres, free tier, ~60 sec to provision).

2. **Push schema** — once `DATABASE_URL` is set:
   ```bash
   make db-push      # starts Docker Postgres and syncs database/prisma/schema.prisma
   ```

3. **Verify**:
   ```bash
   make db-studio    # opens Prisma Studio at localhost:5555
   ```

---

## Tasks (do in order — each must compile before moving on)

### TASK 0 — Extract backend boundary out of Next.js

Status: first extraction complete. The route behavior now lives in shared `packages/core/server/api/controllers/*` modules, the standalone router lives in `packages/core/server/api/router.ts`, the API process starts with `pnpm api:dev`, and the webhook worker starts with `pnpm worker:dev`.

Before adding more product behavior:

1. Create a standalone API service entrypoint.
2. Move merchant/link/event/webhook business logic out of `frontend/app/api/v1/*` and into reusable server modules.
3. Keep `frontend/app/api/v1/*` only as temporary adapter/proxy routes for the demo, or remove them once the web app calls the standalone API directly.
4. Add env var `NEXT_PUBLIC_STEALTHPAY_API_URL` for the web app.
5. Add server-only env vars for the API service: `DATABASE_URL`, `STEALTHPAY_API_ORIGIN`, rate-limit settings, webhook timeout settings.
6. Add worker entrypoint for webhook retries.

The API should be testable without starting the Next.js app.

Run `npx tsc --noEmit` after each task. Run `pnpm build` after task groups.

### TASK 1 — `POST /api/v1/merchants` (SIWS-gated signup)

`frontend/app/api/v1/merchants/route.ts`

**Body:**
```json
{
  "wallet_pubkey": "Vhfm...QEti",
  "label": "Acme Co",
  "siws": { "message": "...", "signature": "...", "address": "Vhfm...QEti" }
}
```

**Behavior:**
1. Verify SIWS with `verifySiwsProof(body.siws, url.host, "signup-merchant")`. On failure → 401.
2. Ensure `verified.address === body.wallet_pubkey`. If mismatch → 403.
3. Check no merchant already exists with that wallet_pubkey. If exists → 409 `{ "error": "Wallet already registered. Use /api/v1/merchants/me with your existing API key." }`.
4. Generate API key + webhook secret + ulid for `merchant.id`.
5. Insert merchant row.
6. **Return** `201 { merchant: { id, wallet_pubkey, label, created_at }, api_key, webhook_secret }`.
   The `api_key` is the **plaintext** key — shown once, never again. Make this explicit in the response shape so the integrator knows to save it.

### TASK 2 — `GET /api/v1/merchants/me` + `PATCH /api/v1/merchants/me`

`frontend/app/api/v1/merchants/me/route.ts`

- `GET`: bearer-gated, returns merchant info (without the api_key_hash or webhook_secret).
- `PATCH`: bearer-gated, accepts `{ label?, webhook_url? }`. If `webhook_url` is updated, also rotate the `webhook_secret` and return the new one in the response so the integrator can update their verification code.

### TASK 3 — `POST /api/v1/payment-links` + `GET` list

`frontend/app/api/v1/payment-links/route.ts`

**POST body:**
```json
{
  "amount": 50000000,      // USDC base units, optional
  "label": "Invoice #4729",
  "customer_label": "Alice — Acme Bank",
  "expires_in_seconds": 86400,
  "metadata": { "external_id": "inv_4729" }
}
```

**Behavior:**
1. `requireMerchant(req)` for auth.
2. `generateLinkId()` → 32-byte linkId (`linkId.hex`, `linkId.bytes`).
3. Slug: random 12 chars (lowercase base58) — must be globally unique. Retry on collision (use `try/catch` on Prisma's `P2002` unique-constraint error, retry up to 3x).
4. `expiresAt = now + expires_in_seconds * 1000` (default `null` if not supplied).
5. Insert `PaymentLink` row.
6. Return `201 { paymentLink: {...} }`. Compute `url = ${origin}/p/${slug}` and include in the response (Important: the payer page will read the `linkIdHex` from the DB by slug; the linkId must be carried into Umbra `optionalData` server-side on the payer flow).

**GET list:**
- Query params: `status`, `limit` (default 50, max 200), `cursor` (paginate by `created_at`).
- Returns `{ paymentLinks: [...], next_cursor: "..." }`.

### TASK 4 — `GET /api/v1/payment-links/:id` + `POST /api/v1/payment-links/:id/cancel`

`frontend/app/api/v1/payment-links/[id]/route.ts`
`frontend/app/api/v1/payment-links/[id]/cancel/route.ts`

- `GET` returns the row, 404 if not found, 403 if it belongs to another merchant.
- `cancel` sets `status = 'cancelled'` if currently `pending`. 409 if already settled or cancelled. No-op for already-cancelled.

### TASK 4A — `POST /api/v1/payment-requests` + public `GET`

Status: implemented.

`POST /api/v1/payment-requests` is bearer-gated and creates the same persisted `PaymentLink` record as the link endpoint, then returns:

```json
{
  "paymentLink": { "url": "https://.../p/abc123", "...": "..." },
  "paymentRequest": {
    "object": "payment_request",
    "protocol": {
      "flow": "public_balance_to_receiver_claimable_utxo",
      "destination_address": "merchant wallet",
      "optional_data_hex": "64 hex chars"
    },
    "agent": {
      "recommended_execution": "umbra_sdk",
      "unsigned_transaction": { "available": false }
    }
  }
}
```

`GET /api/v1/payment-requests/:slug` is public so agents can fetch the request JSON without rendering the browser payment page.

Current limitation: the response does not include raw unsigned Solana transactions. Umbra's current public-balance receiver-claimable flow generates payer-specific proof state and signs protocol transactions inside the payer runtime. Agents should execute the `paymentRequest` with an Umbra-capable wallet runtime for now.

### TASK 5 — `packages/core/lib/webhooks.ts` + `POST /api/v1/events`

**`packages/core/lib/webhooks.ts`**

Sign header format (Stripe-compatible):
```
X-Stealthpay-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>
```
where `v1 = HMAC_SHA256(secret, t + "." + body)`. Receivers reject when `t` is more than 5 minutes off.

Exports:
```ts
buildSignatureHeader(secret, body, nowSec?): string
verifySignatureHeader(secret, body, header, toleranceSec=300): boolean
deliverWebhook({ url, secret, payload }): Promise<{ statusCode, responseBody, durationMs }>
enqueueAndAttempt({ eventId, merchantId, url, secret, payload }): Promise<{ delivered, statusCode? }>
```

`enqueueAndAttempt`:
- Inserts a `WebhookDelivery` row
- Calls `deliverWebhook` (fetch, 10s timeout)
- On 2xx → `deliveredAt = now`, increment `attempts`, persist `statusCode` and `responseBody` (first 4KB)
- On non-2xx / throw → set `nextRetryAt = now + backoff(attempts)`, where `backoff` is `[60s, 5m, 30m, 2h, 24h]`
- Caps at 5 attempts

**`frontend/app/api/v1/events/route.ts`**

`POST /api/v1/events` (Bearer-gated):

```json
{
  "linkIdHex": "01HXG3VYAB04...",
  "amount": 50000000,
  "senderPubkey": "Vhfm...QEti",
  "txSignature": "5g6UR3sCqw...PQ2Jd",
  "timestamp": 1716131456000
}
```

Behavior:
1. `requireMerchant(req)`.
2. Inside a Prisma transaction:
   1. Find `paymentLink` by `(merchantId, linkIdHex)`.
   2. 404 if missing; 409 if `status !== 'pending'` (idempotent — return existing record).
   3. Update: `status = 'paid'`, `paidAmount`, `paidSender`, `paidTxSig`, `paidAt`.
   4. Insert `Event` row with `type = 'payment.succeeded'` and the full payload.
3. After transaction commits, if merchant has `webhookUrl`, call `enqueueAndAttempt`.
4. Return `200 { paymentLink: <updated>, eventId: "..." }`.

`GET /api/v1/events` (Bearer-gated):
- Query params: `since` (ms), `limit` (max 200), `type` filter.

### TASK 6 — `GET /api/v1/webhook-deliveries` + retry

`frontend/app/api/v1/webhook-deliveries/route.ts`
`frontend/app/api/v1/webhook-deliveries/[id]/retry/route.ts`

- List: filter by `status` (`pending` = `deliveredAt IS NULL AND attempts < 5`; `delivered` = `deliveredAt IS NOT NULL`; `failed` = `attempts >= 5 AND deliveredAt IS NULL`).
- Retry: re-runs `deliverWebhook`, regardless of `nextRetryAt`. Increments `attempts`. Updates result.

### TASK 7 — Wire `optionalData = linkId.bytes` into payer flow

**`packages/core/lib/umbra.ts createReceiverClaimablePayment`**

Accept a new optional `optionalData: Uint8Array` (32 bytes). When provided, pass it to the SDK call:

```ts
const raw = await createUtxo(
  { destinationAddress, mint: USDC_MINT, amount },
  { optionalData: optionalDataBytes }
);
```

**`frontend/app/p/[slug]/page.tsx`**

- Server-side, look up the `PaymentLink` by `slug` (it's already SSR'd; just add the lookup).
- If found, pass `linkIdHex` + `amount` (if set) to the `<PayForm />` client component as props.
- The form converts `linkIdHex` → `Uint8Array(32)` via `linkIdFromHex(...)`.bytes and includes it in the `createReceiverClaimablePayment` call.
- If `amount` is fixed by the link, pre-fill the amount input and disable user editing (use the link's exact amount).

If the page lookup fails (link expired/cancelled/missing), render an empty state explaining the link is no longer valid.

### TASK 8 — Refactor `CreatorWorkspace` → `MerchantConsole`

Status: initial implementation exists in `frontend/components/MerchantConsole.tsx`.

`frontend/components/MerchantConsole.tsx` (and update `frontend/app/page.tsx` to use it).

The current 3-card dashboard (SetupCompleteCard + CreatePagePromptCard + InboxPromptCard) was good for the creator framing. For the infra framing, it should show:

```
Row 1 (3-col, same visual grammar as today):
  [ Wallet setup ✓ ]   [ Create payment link → ]   [ Incoming → /inbox ]

Row 2: API credentials card (NEW)
  - "Show API key" button (only reveals if shown for the first time since signup)
  - Webhook URL field + Save
  - Webhook secret (revealed once, with "Rotate" button)

Row 3: Payment links table (renamed from "Payment pages")
  - Status badge: pending | paid | expired | cancelled
  - Customer label column
  - Amount column
  - Paid sender column (truncated)
  - Created column
  - Actions: copy URL, open page, cancel (if pending)
```

The pre-registration state (wallet connected but no merchant row yet) shows the registration flow as today, but the side cards are gated behind merchant signup.

When signup completes, show the API key in a **modal that the user must explicitly dismiss** — this is the only time they see the plaintext key.

### TASK 9 — Payment sessions and one-time references

Add a `PaymentSession` model and API. A link can be reusable, but every actual payment attempt must have its own session and its own random public reference.

New fields on `PaymentLink`:

```text
max_successful_payments optional
successful_payment_count default 0
```

New model:

```text
PaymentSession
  id
  merchantId
  paymentLinkId
  referencePubkey unique
  amount optional
  expiresAt
  status: created | submitted | indexed | succeeded | expired | failed | late | needs_review
  payerWallet optional
  indexedTxSig optional
  indexedAmount optional
  indexedMint optional
  indexedAt optional
  createdAt
```

API:

```text
POST /api/v1/payment-sessions
GET  /api/v1/payment-sessions/:id
POST /api/v1/payment-sessions/:id/attempts
```

Rules:

1. Refuse sessions for expired, cancelled, or fully paid links.
2. Create a fresh random reference public key per session.
3. Give sessions a short expiry, default 15 minutes.
4. Reusable links can create many sessions.
5. One-time links set `max_successful_payments = 1`.

### TASK 10 — Indexer-first reconciliation

Add an indexer worker path that watches active session references on mainnet.

MVP:

```text
1. Rust worker fetches active references from `/internal/indexer/active-references`.
2. Yellowstone subscription watches transactions with `accountRequired = [UMBRA_PROGRAM_ID]`.
3. Worker reconstructs account keys, loaded ALT keys, top-level instructions, inner instructions, logs, memos, and token balance deltas.
4. Worker matches active references in account keys, Memo text, logs, or raw instruction data.
5. Worker validates transaction success, Umbra deposit instruction, USDC mint, and amount delta.
6. Worker posts matched deposits to `/internal/indexer/umbra-deposits`.
7. API upserts `IndexedUmbraDeposit`.
8. API reconciles into `PaymentSession`, `PaymentLink`, `Event`, and `WebhookDelivery`.
```

Do not use raw `logsSubscribe` as the primary implementation. It does not handle many references cleanly because each `mentions` filter watches one address. The repo now uses a Rust Yellowstone worker; production hardening should add provider-specific replay/backfill and sharding if Umbra program volume becomes too high.

Critical integration task:

```text
Ensure the payer's actual Umbra deposit transaction mentions the session reference before wallet signing.
```

Preferred implementation order:

1. Use any Umbra SDK-supported public reference/extra instruction path.
2. If unavailable, wrap the signer/transaction builder and inject a Memo/reference instruction before signing.
3. If safe mutation is not possible, use payer callback as fallback: payer posts the returned tx signature, then backend verifies it on-chain.

### TASK 10A — Optional claim-box scanner

Claim-box scanning is no longer the primary detection path. Keep it as optional confirmation.

Scanner modes:

```text
browser scanner
merchant-run scanner
hosted scanner with explicit viewing permission
```

Scanner observations can confirm that an indexed deposit became a merchant-claimable UTXO, but the default product should work without claim-box viewing rights.

### TASK 11 — `scripts/demo.mjs` (end-to-end terminal demo)

The thing judges will actually watch. Output should show: signup -> create link -> create payment session -> pay with Umbra -> indexer detects reference -> webhook delivery -> done.

Accepts:
- `STEALTHPAY_API_URL` env var (default `http://localhost:3000`)
- `--webhook-url <url>` flag (default: prompt user to provide a webhook.site URL)
- `--amount <usdc>` flag (default 0.05)

Flow:
1. Generate a fresh Solana keypair (or reuse one from `/tmp/stealthpay-demo-key.json` for reruns).
2. Sign an SIWS proof and POST to `/api/v1/merchants`. Capture `api_key`.
3. PATCH `/api/v1/merchants/me` with the webhook URL.
4. POST `/api/v1/payment-links { amount, label, customer_label, expires_in_seconds }`. Print the share URL.
5. Open the payer link or call `POST /api/v1/payment-sessions` to create a session. Print the random reference pubkey.
6. Pay through Umbra with a transaction that mentions the reference.
7. Poll `GET /api/v1/payment-sessions/:id` every 3s until `status === 'succeeded'`, with a spinner.
8. Print the resolved session record (amount, payer, tx_sig, reference).
9. If the webhook URL was webhook.site, poll its API and print the received payload. Otherwise just print "check your webhook endpoint."

---

## Coordination rules

- **Schema is locked.** Adding fields: append to `database/prisma/schema.prisma`, run `pnpm db:push`. Note the change in your commit. Don't drop or rename columns.
- **All API responses are JSON.** Errors look like `{ "error": "..." }` with an appropriate status code.
- **Use the existing helpers** (`requireMerchant`, `prisma`, `generateLinkId`, `signSiwsProof`/`verifySiwsProof`).
- **`requireMerchant` is now async** — `await` it.
- **Typecheck after each task**: `npx tsc --noEmit`. Build after each group: `pnpm build`.

---

## What success looks like

When all 11 tasks are done, running `node scripts/demo.mjs --webhook-url https://webhook.site/abc...` should:
1. Sign up a fresh merchant in ~3 seconds
2. Create a payment link
3. Print the URL + QR
4. Wait for a payment (you visit the URL, pay with a separate wallet, sign one Umbra deposit tx)
5. Detect the payment within ~30s of confirmation
6. Show the payload at webhook.site within seconds of detection
7. Exit cleanly

That's the demo. The same flow works against the live mainnet program once `DATABASE_URL` is supplied.

---

## Reference

- `PRIVACY_MODEL.md` — what the chain reveals; trusted-backend privacy model
- `COST_ANALYSIS.md` — per-action SOL/USDC costs
- `PROJECT_STATUS.md` — current state and known risks
- `COMPONENT_ARCHITECTURE.md` — API, payer flow, Yellowstone indexer, reconciliation, and worker design
- `README.md` — product overview
- `ARCHITECTURE.md` — target service boundaries
