# Stealthpay Privacy Model

This document defines what Stealthpay hides, from whom, and what it intentionally does not hide.

## TL;DR

Stealthpay uses a **trusted-backend** model.

Umbra provides public-chain privacy. Stealthpay provides operational infrastructure.

| Question | Answer |
|---|---|
| Can public chain observers see direct payments into the merchant wallet? | No. Payers deposit into Umbra. |
| Can public chain observers identify the recipient of a deposit? | No, not from the deposit alone. |
| Can public chain observers see deposit amounts and payer wallets? | Yes. The payer signs the deposit and the deposit amount is visible. |
| Can public chain observers see Stealthpay references? | Yes, but each reference should be a fresh random one-time public key with no semantic meaning outside Stealthpay. |
| Can public chain observers link deposits to later merchant withdrawals? | No. Umbra's UTXO/nullifier design breaks that link. |
| Can public chain observers see withdrawal amounts? | Yes. Withdrawals are normal public USDC transfers. |
| Can Stealthpay backend see merchant payment records? | Yes. This is intentional in the first version. |
| Does Stealthpay store wallet private keys or Umbra master seed material? | No. Wallet signing and viewing-key derivation stay client-side. |

Honest product claim:

> Stealthpay hides recipient income from the public Solana ledger. Stealthpay's backend is trusted infrastructure, similar to Stripe knowing merchant payments.

## Actors

### Public Chain Observer

Anyone looking at Solscan, RPC data, indexers, analytics tools, or the merchant wallet.

They can see:

- payer wallets depositing into Umbra
- deposit amounts
- Umbra program interactions
- random one-time Stealthpay references, if present in the transaction
- merchant wallet setup with Umbra
- merchant withdrawals from Umbra
- withdrawal amounts

They cannot directly see:

- which merchant a deposit was for
- what a random Stealthpay reference means
- encrypted `optionalData`
- claim amounts
- merchant encrypted balance
- which deposits funded a withdrawal
- the merchant's full inbound payment stream

### Stealthpay Backend

The backend is trusted infrastructure.

It may see and store:

- merchant wallet
- merchant profile
- API key hash
- webhook URL and webhook secret
- payment link ID and slug
- payment session ID and one-time reference mapping
- requested amount
- customer label and merchant metadata
- paid status
- payment amount
- sender wallet
- deposit transaction signature
- event records
- webhook delivery logs

It must not see or store:

- merchant wallet private keys
- Umbra master seed material
- raw wallet signatures beyond auth verification needs
- arbitrary decrypted Umbra data unrelated to the merchant's own links/events

### Merchant / Recipient

The merchant has wallet access and Umbra viewing keys.

They can see:

- their payment links
- their paid/unpaid statuses
- sender wallets for known payment events
- decrypted `optionalData`
- claimable UTXOs
- encrypted balance after local query
- claim and withdrawal status

### Payer

The payer sees their own transaction and can prove they paid.

They cannot see:

- the merchant's other payments
- the merchant's encrypted balance
- the merchant's other payers
- which future withdrawal their deposit funds

### Umbra / Relayer / Arcium

Umbra and Arcium are part of the underlying protocol trust model.

- Umbra relayer signs/pays claim transactions.
- Arcium MPC nodes process encrypted balance operations.
- No single public chain observer gets the merchant's plaintext balance from these transactions.

## Chain Visibility By Phase

### 1. Merchant Setup

The merchant registers with Umbra.

Visible:

- merchant wallet creates/initializes Umbra user accounts
- X25519 public key registration
- anonymous usage registration
- computation/rent cleanup transactions

Hidden:

- no payment income is revealed during setup

Tradeoff:

- observers can know the wallet uses Umbra.

### 2. Payer Deposit

The payer creates a receiver-claimable UTXO through Umbra.

Visible:

- payer wallet
- deposit amount
- token mint
- Umbra program interaction
- random one-time Stealthpay reference, if the payment uses indexer-first detection
- temporary proof buffer
- deposit into Umbra pool

Hidden from public observers:

- merchant recipient
- payment link/session meaning behind the random reference
- link ID / invoice ID in `optionalData`
- future claim/withdraw linkage

Visible to Stealthpay after indexer reconciliation:

- random reference
- payment session
- payment link
- merchant
- amount
- sender wallet
- tx signature
- event timestamp

Visible to Stealthpay after optional scanner submission:

- link ID
- amount
- sender wallet
- tx signature
- event timestamp

### 3. Merchant Claim

The merchant scans and claims a UTXO into encrypted balance.

Visible:

- Umbra relayer transactions
- nullifier/linker buffer updates
- encrypted balance ciphertext changes
- Arcium callback transactions

Hidden from public observers:

- claim amount
- which deposit was claimed
- merchant's remaining encrypted balance

### 4. Merchant Withdraw

The merchant withdraws from encrypted balance to public USDC.

Visible:

- merchant wallet signs withdraw
- withdrawal amount
- destination public token account
- computation/rent cleanup

Hidden:

- which deposits funded the withdrawal
- total income still inside encrypted balance

## Reconciliation Model

Stealthpay needs merchant-friendly payment status. That requires reconciliation.

The default product uses indexer-first reconciliation with random one-time public references. Optional Umbra claim-box scanning can add receiver-side confirmation.

### Random One-Time Public Reference

Each concrete payment attempt gets a short-lived `PaymentSession` with a fresh random Solana reference public key.

The payer's Umbra deposit transaction mentions that reference. Public observers can see the reference, but it does not encode the merchant, link, invoice, customer, or amount. Stealthpay maps it privately:

```text
reference_pubkey -> payment_session_id -> payment_link_id -> merchant_id
```

Flow:

```text
Backend creates PaymentLink
Payer starts PaymentSession
Backend generates random reference_pubkey
Payer pays through Umbra with transaction mentioning reference_pubkey
Indexer detects the reference on mainnet
Backend validates successful Umbra USDC deposit
Backend marks PaymentSession/PaymentLink paid
Backend fires webhook
```

This path does not require claim-box viewing rights.

### Optional Link ID In `optionalData`

Each payment link gets a unique 32-byte link ID.

The payer flow can also include that link ID in Umbra `optionalData`. Public observers cannot read it. A merchant scanner can decrypt it and submit it to Stealthpay as an optional confirmation path.

Flow:

```text
Backend creates PaymentLink(linkIdHex)
Payer pays through /p/:slug
PayForm passes linkId bytes into Umbra optionalData
Merchant scanner decrypts UTXO optionalData
Scanner POSTs event to Stealthpay
Backend marks PaymentLink as paid
Backend fires webhook
```

This path requires merchant viewing capability, so it should be explicit and optional: browser scanner, merchant-run scanner, or hosted scanner with permission.

### Sender Wallet

The payer wallet is public because it signs the deposit. The scanner/event flow records it for merchant UX, support, and webhook payloads.

This is useful when a merchant already knows a customer's wallet, but the random session reference is the primary default reconciliation key.

## What Stealthpay Does Not Hide

Stealthpay does not hide:

1. Payer wallet from public chain observers.
2. Deposit amount from public chain observers.
3. Withdrawal amount from public chain observers.
4. Merchant Umbra account existence.
5. Payment records from Stealthpay backend.
6. Merchant running total from Stealthpay backend if all payments are recorded through Stealthpay.

This is acceptable for the first product because the user problem is public-chain visibility, not hiding from the payment processor.

## What Stealthpay Does Hide

Stealthpay hides from public chain observers:

1. Recipient of a specific deposit.
2. Link between a deposit and a claim.
3. Link between a deposit and a withdrawal.
4. Claim amounts.
5. Encrypted balance.
6. Link IDs, invoice IDs, and merchant metadata in `optionalData`.
7. Merchant inbound payment stream as seen from the merchant wallet.

## Copy Rules

Allowed:

- "Private from public chain observers."
- "Public observers cannot reconstruct your incoming payment stream from your wallet."
- "Stealthpay is trusted payment infrastructure."
- "Umbra breaks the public deposit-to-recipient link."

Not allowed:

- "Stealthpay cannot see your payments."
- "No one can see who paid you."
- "The payer is anonymous."
- "Withdrawal amounts are private."
- "Your income is hidden from everyone."

## Judge Pitch

If a judge asks what the chain reveals:

> "The payer wallet and deposit amount are visible, but the recipient is not. The payment lands in Umbra, not directly in the merchant wallet. Claims update encrypted balance through the relayer, and withdrawals are unlinkable to the original deposits. Stealthpay is trusted infrastructure, so our backend records merchant payment status and webhooks, but public observers cannot reconstruct the merchant's income stream from Solana."

## See Also

- [PROJECT_VISION.md](./PROJECT_VISION.md)
- [README.md](./README.md)
- [INFRA.md](./INFRA.md)
- [COST_ANALYSIS.md](./COST_ANALYSIS.md)
- [PROJECT_STATUS.md](./PROJECT_STATUS.md)
