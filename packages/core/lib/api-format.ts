import type { Event, Merchant, PaymentLink, PaymentSession, WebhookDelivery } from "@prisma/client";

type MerchantPublic = Pick<Merchant, "id" | "walletPubkey" | "label" | "webhookUrl" | "createdAt">;

export function formatMerchant(merchant: MerchantPublic) {
  return {
    id: merchant.id,
    wallet_pubkey: merchant.walletPubkey,
    label: merchant.label,
    webhook_url: merchant.webhookUrl,
    created_at: merchant.createdAt.toISOString()
  };
}

export function formatPaymentLink(paymentLink: PaymentLink, origin?: string) {
  const base = {
    id: paymentLink.id,
    merchant_id: paymentLink.merchantId,
    link_id_hex: paymentLink.linkIdHex,
    slug: paymentLink.slug,
    url: origin ? `${origin}/p/${paymentLink.slug}` : undefined,
    amount: paymentLink.amount?.toString() ?? null,
    label: paymentLink.label,
    customer_label: paymentLink.customerLabel,
    status: paymentLink.status,
    max_successful_payments: paymentLink.maxSuccessfulPayments,
    successful_payment_count: paymentLink.successfulPaymentCount,
    paid_amount: paymentLink.paidAmount?.toString() ?? null,
    paid_sender: paymentLink.paidSender,
    paid_tx_sig: paymentLink.paidTxSig,
    paid_at: paymentLink.paidAt?.toISOString() ?? null,
    expires_at: paymentLink.expiresAt?.toISOString() ?? null,
    metadata: paymentLink.metadata,
    created_at: paymentLink.createdAt.toISOString()
  };

  if (!origin) {
    const { url: _url, ...withoutUrl } = base;
    return withoutUrl;
  }

  return base;
}

export function formatPaymentSession(paymentSession: PaymentSession) {
  return {
    id: paymentSession.id,
    merchant_id: paymentSession.merchantId,
    payment_link_id: paymentSession.paymentLinkId,
    reference_pubkey: paymentSession.referencePubkey,
    amount: paymentSession.amount?.toString() ?? null,
    expires_at: paymentSession.expiresAt.toISOString(),
    status: paymentSession.status,
    payer_wallet: paymentSession.payerWallet,
    indexed_tx_sig: paymentSession.indexedTxSig,
    indexed_amount: paymentSession.indexedAmount?.toString() ?? null,
    indexed_mint: paymentSession.indexedMint,
    indexed_at: paymentSession.indexedAt?.toISOString() ?? null,
    created_at: paymentSession.createdAt.toISOString(),
    updated_at: paymentSession.updatedAt.toISOString()
  };
}

export function formatEvent(event: Event) {
  return {
    id: event.id,
    merchant_id: event.merchantId,
    payment_link_id: event.paymentLinkId,
    type: event.type,
    payload: event.payload,
    created_at: event.createdAt.toISOString()
  };
}

export function formatWebhookDelivery(delivery: WebhookDelivery) {
  return {
    id: delivery.id,
    event_id: delivery.eventId,
    merchant_id: delivery.merchantId,
    url: delivery.url,
    status_code: delivery.statusCode,
    response_body: delivery.responseBody,
    attempts: delivery.attempts,
    next_retry_at: delivery.nextRetryAt?.toISOString() ?? null,
    delivered_at: delivery.deliveredAt?.toISOString() ?? null,
    created_at: delivery.createdAt.toISOString()
  };
}

export function parseBaseUnits(value: unknown, fieldName = "amount"): string | null {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${fieldName} must be a non-negative safe integer in base units.`);
    }
    return BigInt(value).toString();
  }

  if (typeof value === "string") {
    if (!/^\d+$/.test(value)) {
      throw new Error(`${fieldName} must be an integer string in base units.`);
    }
    return BigInt(value).toString();
  }

  throw new Error(`${fieldName} must be a number or integer string in base units.`);
}

export function parseJsonObject(value: unknown, fieldName = "metadata") {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${fieldName} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}
