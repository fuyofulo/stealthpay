# Stealthpay — Mainnet Cost Analysis

Date: 2026-05-19
Verified using test wallet `5nAcYH7isg3DLRw7H8qZ92vamyV87ZNNp9NNri8Zj712` on Solana mainnet.
SOL price assumed at $84 throughout.

Scope: this document measures Umbra on-chain costs. It does not imply Stealthpay is a zero-knowledge backend. The product uses a trusted backend for link status, events, and webhooks; see `PRIVACY_MODEL.md`.

## Mainnet Verification Status

All flows confirmed working end-to-end on mainnet (not just simulated):

| Path | Status | Sample tx |
|---|---|---|
| Umbra user registration (3 txs + MPC) | ✅ | `4Bfqs3gUWk…`, `5GoueRrLss…`, `5oKc7ZqT1k…` |
| `CreatePublicStealthPoolDepositInputBuffer` (broken on devnet) | ✅ | `3yggWsCjsi…` |
| `DepositIntoStealthPoolFromPublicBalance` | ✅ | `5EJn1zWcGL…` |
| Public-balance → **self**-claimable UTXO | ✅ | Same as above |
| Public-balance → **receiver**-claimable UTXO | ✅ | `5g6UR3sCqw…` |
| UTXO appears in scanner's `publicReceived` / `publicSelfBurnable` | ✅ | — |
| Claim self-claimable → encrypted balance (Umbra relayer pays) | ✅ | `52a8XFbfiJ…` |
| Claim receiver-claimable → encrypted balance | ✅ | `4WQ8A4Y23P…` + callback `uC2eBvK923…` |
| Encrypted-balance query | ✅ | — |
| Encrypted → public withdraw | ✅ | `2r35P7v5E1…` |
| Real USDC returns to wallet | ✅ | — |

## Per-Action Cost Breakdown

### Creator Registration (one-time per wallet)

| Tx | Net lamport flow | Notes |
|---|---|---|
| `InitialiseEncryptedUserAccount` | −3,011,720 | 3,006,720 rent locked in EncryptedUserAccount PDA + 5,000 fee |
| `RegisterTokenPublicKey` | −10,000 | Just the fee — writes to existing PDA |
| `RegisterUserForAnonymousUsage + QueueComputation` | −6,094,616 | 6,084,616 rent for Arcium computation account + 10,000 fee |
| MPC callbacks (×3) | 0 | Paid by Arcium worker nodes |
| `ClaimComputationRent` | +6,064,120 | Computation account closes, rent comes back |

**Net registration cost: 3,052,216 lamports ≈ $0.256**

- $0.254 locked rent in EncryptedUserAccount PDA + ancillary PDAs
- $0.0025 burned tx fees

> Rent recoverability: Umbra's program has a `CloseEncryptedUserAccountEventV1` type defined, but **no close-user-account instruction is exposed via the SDK/Codama bindings.** Treat this rent as permanent until Umbra ships the close instruction in a future SDK.

### Per Payment (paid by payer)

| Tx | Net lamport flow | Notes |
|---|---|---|
| `CreatePublicStealthPoolDepositInputBuffer` | −4,849,160 | 4,844,160 rent for proof buffer + 5,000 fee |
| `DepositIntoStealthPoolFromPublicBalance` | +3,614,200 | Closes proof buffer, refunds rent minus protocol fee, minus 5,000 fee |

**Net per payment cost: 1,234,960 lamports ≈ $0.104**

Inside that $0.104:
- **$0.103 is Umbra's protocol fee** (the gap between rent locked and rent refunded — Umbra keeps this in SOL)
- **$0.0008 is burned tx fees**

USDC side: **zero fee on deposit.** Full amount enters the pool.

Payer requirements:
- ATA must exist (rent ~0.002 SOL one-time per payer if not already)
- ~0.01 SOL liquid in wallet during the deposit (most refunds)
- Umbra registration is required for the payer in the current receiver-claimable SDK path

Note: the payer wallet used for the verified mainnet tests was already Umbra-registered, so the one-time payer onboarding cost is not included in the per-payment table above.

### Per Claim (paid by Umbra relayer)

| Tx | Who pays |
|---|---|
| `UpdateConfidentialNullifierAndLinkerBuffer` | Umbra relayer |
| `ClaimIntoExistingSharedBalanceV11 + QueueComputation` | Umbra relayer |
| MPC callbacks (×3) | Arcium workers |
| `CloseConfidentialNullifierAndLinkerBuffer` | Umbra relayer |

**Creator SOL cost: $0**

**USDC protocol fee: ~0.42% of claimed amount** (measured: 212 lamports on 50,000 → 0.424%; 84 lamports on 20,000 → 0.42%)

> SDK constraint: `MAX_UTXOS_PER_PROOF = 1` for receiver-claimable claims. 10 UTXOs = 10 separate claim operations (can run in parallel).

### Per Withdraw (paid by creator)

| Tx | Net lamport flow |
|---|---|
| `WithdrawFromSharedBalance + QueueComputation` | −10,202,969 (10M temp rent + 5,000 fee) |
| MPC callbacks (×3) | Arcium pays |
| Callback executes withdraw + partial rent refund | +3,486,960 |
| `ClaimComputationRent` | +6,690,520 (closes computation account) |

**Net withdraw cost: 25,489 lamports ≈ $0.002**

USDC fee on withdraw: **0** (no protocol fee on the encrypted→public exit).

Withdraw requirements:
- Creator must have ≥0.01 SOL liquid during the operation, even though most refunds back

## Worked Example: 10 Payers × 0.1 USDC

### Plain SPL transfer (baseline)

| Item | Cost |
|---|---|
| Creator setup | $0 (ATA assumed exists) |
| 10 × tx fees | 50,000 lamports = $0.0042 |
| **Total** | **$0.0042** |
| Creator receives | 1.0 USDC |
| Privacy | None — observers see all 10 inbound transfers and can sum income |

### Umbra flow

| Bucket | Who pays | Lamports / USDC | USD |
|---|---|---|---|
| Creator setup (locked rent) | Creator, once | 3,022,216 SOL | $0.254 |
| Creator setup (burned fees) | Creator, once | 30,000 SOL | $0.0025 |
| 10 × payer deposit | Payers | 12,349,600 SOL | $1.038 |
| 10 × claim USDC fees | Deducted on-chain | 4,200 USDC base units | $0.0042 |
| Withdraw | Creator | 25,489 SOL | $0.0021 |
| **Total system cost** | | | **~$1.30** |
| **Creator receives in public ATA** | | | **0.9958 USDC** |

### Side-by-side

| | Plain SPL | Umbra |
|---|---|---|
| Total system cost | $0.0042 | ~$1.30 |
| Creator receives | 1.0 USDC | 0.9958 USDC |
| % overhead on $1 face | 0.4% | 130% |
| Privacy | None | Recipient + amounts hidden, sweep-time link broken |

## Scaling Profile

Per-payment SOL cost is **flat** (~$0.10), not proportional. So the % overhead drops rapidly as payment size grows.

| Payment size | 10 payments total | Umbra cost | Effective overhead |
|---|---|---|---|
| $0.10 | $1.00 face | $1.30 | 130% |
| $1 | $10 face | $1.34 | 13.4% |
| $5 | $50 face | $1.51 | 3.0% |
| $25 | $250 face | $2.35 | **0.94%** |
| $100 | $1,000 face | $5.50 | **0.55%** |

Compare to traditional payment processors:
- Stripe: 2.9% + $0.30 per payment
- PayPal: ~3.5%
- Square: 2.6% + $0.10

Umbra crosses below Stripe at roughly **$10/payment** and gets cheaper as amounts grow. Privacy is on top of that.

## Demo Sizing

For a hackathon demo with realistic numbers:
- 3 payments × $25 = $75 face value
- Cost: $0.254 setup (one-time) + 3 × $0.104 deposit + 3 × $0.105 claim fee + $0.002 withdraw ≈ **$0.88**
- Effective overhead: **1.2% of $75**

At realistic payment sizes this is competitive with traditional processors, while adding public-chain recipient privacy.

## Caveats

1. **Mainnet RPC**: public `api.mainnet-beta.solana.com` rate-limits aggressively. Use a paid RPC (Alchemy/Helius/Triton) for the dev server. WebSocket subscriptions specifically need an endpoint that supports `accountSubscribe` (Alchemy free tier's WSS rejected it — fell back to public WSS for MPC callback tracking).

2. **Creator rent is locked**: $0.26 stays in PDAs forever until Umbra exposes a close-account instruction. For a real product, this should be amortized as a sunk onboarding cost.

3. **MPC callback latency**: claim took ~45s in one test, several minutes in another. Network congestion and MPC node availability vary. Build UI accordingly (progress callbacks via `onProgress`).

4. **Public RPC ≠ production RPC**: A production deployment needs paid RPC for both HTTP and WSS to avoid the rate-limit and feature-availability issues we hit.

5. **MAX_UTXOS_PER_PROOF = 1**: Each receiver-claimable claim is one UTXO. The creator dashboard's "Claim all" button should fire N parallel claims, not a single batched one.

## Test wallet final state (after all our tests)

- SOL: ~0.046
- USDC public ATA: 0.07
- USDC encrypted balance: 0.029704
- Total assets remaining: ~$1 worth of test funds
- Secret key at `/tmp/umbra-mainnet-test-key.json` (delete when done)
