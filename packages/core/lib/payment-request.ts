import type { Merchant, PaymentLink, PaymentSession } from "@prisma/client";
import { PublicKey } from "@solana/web3.js";
import {
  SOLANA_NETWORK,
  UMBRA_INDEXER_URL,
  UMBRA_PROGRAM_ID,
  UMBRA_RELAYER_URL,
  USDC_DECIMALS,
  USDC_MINT,
  USDC_SYMBOL
} from "./solana";

type PaymentLinkWithMerchant = PaymentLink & {
  merchant: Pick<Merchant, "walletPubkey" | "label">;
};

type PaymentSessionWithLink = PaymentSession & {
  paymentLink: PaymentLinkWithMerchant;
};

function referencePubkeyToOptionalDataHex(referencePubkey: string) {
  return Buffer.from(new PublicKey(referencePubkey).toBytes()).toString("hex");
}

export function formatPaymentRequest(
  paymentLink: PaymentLinkWithMerchant,
  options: {
    webOrigin?: string;
    apiUrl?: string;
  } = {}
) {
  const paymentUrl = options.webOrigin
    ? `${options.webOrigin.replace(/\/+$/, "")}/p/${paymentLink.slug}`
    : undefined;

  return {
    object: "payment_request",
    version: "2026-05-20",
    id: paymentLink.id,
    slug: paymentLink.slug,
    status: paymentLink.status,
    payment_url: paymentUrl,
    api_url: options.apiUrl,
    amount: paymentLink.amount?.toString() ?? null,
    currency: USDC_SYMBOL,
    decimals: USDC_DECIMALS,
    link_id_hex: paymentLink.linkIdHex,
    merchant: {
      wallet_pubkey: paymentLink.merchant.walletPubkey,
      label: paymentLink.merchant.label
    },
    protocol: {
      name: "umbra",
      flow: "public_balance_to_receiver_claimable_utxo",
      network: SOLANA_NETWORK,
      mint: USDC_MINT,
      umbra_program_id: UMBRA_PROGRAM_ID,
      indexer_url: UMBRA_INDEXER_URL,
      relayer_url: UMBRA_RELAYER_URL,
      destination_address: paymentLink.merchant.walletPubkey,
      optional_data_hex: paymentLink.linkIdHex,
      optional_data_encoding: "bytes32_hex"
    },
    agent: {
      recommended_execution: "umbra_sdk",
      required_wallet_capabilities: ["solana:signMessage", "solana:signTransaction"],
      sdk_call: {
        package: "@umbra-privacy/sdk",
        factory: "getPublicBalanceToReceiverClaimableUtxoCreatorFunction",
        args: {
          destinationAddress: paymentLink.merchant.walletPubkey,
          mint: USDC_MINT,
          amount: paymentLink.amount?.toString() ?? null
        },
        options: {
          optionalDataHex: paymentLink.linkIdHex
        }
      },
      unsigned_transaction: {
        available: false,
        reason:
          "Umbra public-balance receiver-claimable deposits currently require payer-side SDK execution. The SDK derives payer-specific UTXO/proof state, asks the payer wallet to sign protocol transactions, and forwards them during the flow. Agents should execute this payment_request with an Umbra-capable wallet runtime instead of expecting one prebuilt unsigned transaction from Stealthpay."
      }
    },
    metadata: paymentLink.metadata,
    created_at: paymentLink.createdAt.toISOString(),
    expires_at: paymentLink.expiresAt?.toISOString() ?? null
  };
}

export function formatPaymentSessionRequest(
  paymentSession: PaymentSessionWithLink,
  options: {
    webOrigin?: string;
    apiUrl?: string;
  } = {}
) {
  const paymentLink = paymentSession.paymentLink;
  const optionalDataHex = referencePubkeyToOptionalDataHex(paymentSession.referencePubkey);
  const paymentUrl = options.webOrigin
    ? `${options.webOrigin.replace(/\/+$/, "")}/p/${paymentLink.slug}`
    : undefined;

  return {
    object: "payment_request",
    version: "2026-05-20",
    id: paymentLink.id,
    slug: paymentLink.slug,
    status: paymentLink.status,
    payment_url: paymentUrl,
    api_url: options.apiUrl,
    payment_session: {
      id: paymentSession.id,
      reference_pubkey: paymentSession.referencePubkey,
      amount: paymentSession.amount?.toString() ?? null,
      status: paymentSession.status,
      expires_at: paymentSession.expiresAt.toISOString()
    },
    amount: paymentSession.amount?.toString() ?? paymentLink.amount?.toString() ?? null,
    currency: USDC_SYMBOL,
    decimals: USDC_DECIMALS,
    link_id_hex: paymentLink.linkIdHex,
    merchant: {
      wallet_pubkey: paymentLink.merchant.walletPubkey,
      label: paymentLink.merchant.label
    },
    protocol: {
      name: "umbra",
      flow: "public_balance_to_receiver_claimable_utxo",
      network: SOLANA_NETWORK,
      mint: USDC_MINT,
      umbra_program_id: UMBRA_PROGRAM_ID,
      indexer_url: UMBRA_INDEXER_URL,
      relayer_url: UMBRA_RELAYER_URL,
      destination_address: paymentLink.merchant.walletPubkey,
      amount: paymentSession.amount?.toString() ?? paymentLink.amount?.toString() ?? null,
      reference_pubkey: paymentSession.referencePubkey,
      optional_data_hex: optionalDataHex,
      optional_data_encoding: "bytes32_hex"
    },
    agent: {
      recommended_execution: "umbra_sdk",
      required_wallet_capabilities: ["solana:signMessage", "solana:signTransaction"],
      sdk_call: {
        package: "@umbra-privacy/sdk",
        factory: "getPublicBalanceToReceiverClaimableUtxoCreatorFunction",
        args: {
          destinationAddress: paymentLink.merchant.walletPubkey,
          mint: USDC_MINT,
          amount: paymentSession.amount?.toString() ?? paymentLink.amount?.toString() ?? null
        },
        options: {
          optionalDataHex,
          referencePubkey: paymentSession.referencePubkey
        }
      },
      unsigned_transaction: {
        available: false,
        reason:
          "Umbra public-balance receiver-claimable deposits currently require payer-side SDK execution. This payment session includes a Stealthpay reference for indexer reconciliation; agents should execute it with an Umbra-capable wallet runtime and report the resulting signatures."
      }
    },
    metadata: paymentLink.metadata,
    created_at: paymentSession.createdAt.toISOString(),
    expires_at: paymentSession.expiresAt.toISOString()
  };
}
