import { ulid } from "ulid";
import { prisma } from "./prisma";

type PrismaLike = typeof prisma & Record<string, any>;

export type IndexedDepositInput = {
  referencePubkey: string;
  signature: string;
  slot: bigint | number | string;
  blockTime?: Date | number | string | null;
  payerWallet?: string | null;
  umbraProgramId: string;
  mint?: string | null;
  amountBaseUnits?: bigint | number | string | null;
  validationStatus?: string;
  rawTransaction?: unknown;
};

export type ReconciliationResult = {
  status: "skipped" | "indexed" | "succeeded" | "late" | "needs_review" | "expired";
  reason?: string;
  paymentSessionId?: string;
  eventId?: string;
};

const TERMINAL_SESSION_STATUSES = new Set(["succeeded", "late", "needs_review", "expired", "failed"]);
const ACTIVE_SESSION_STATUSES = ["created", "submitted", "indexed"];
const ACTIVE_LINK_STATUSES = new Set(["active", "pending"]);

function delegate(client: PrismaLike, name: string) {
  const value = client[name];
  return value && typeof value === "object" ? value : null;
}

function toDate(value: IndexedDepositInput["blockTime"]) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value > 10_000_000_000 ? value : value * 1000);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function amountToBigInt(value: unknown) {
  if (value === null || value === undefined) return null;
  try {
    return BigInt(value as string | number | bigint);
  } catch {
    return null;
  }
}

function jsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, jsonSafe(entry)]));
  }
  return value ?? null;
}

function isExpiredAt(expiresAt: unknown, observedAt: Date) {
  return expiresAt instanceof Date && observedAt > expiresAt;
}

function eventPayload(type: string, session: any, deposit: IndexedDepositInput, status: string) {
  return {
    type,
    merchant_id: session.merchantId,
    payment_link_id: session.paymentLinkId,
    payment_session_id: session.id,
    reference_pubkey: deposit.referencePubkey,
    amount: deposit.amountBaseUnits?.toString() ?? null,
    mint: deposit.mint ?? null,
    payer_wallet: deposit.payerWallet ?? null,
    tx_signature: deposit.signature,
    status
  };
}

async function queueWebhookIfConfigured(client: PrismaLike, merchant: any, event: any, payload: unknown) {
  const webhookDelivery = delegate(client, "webhookDelivery");
  if (!webhookDelivery || !merchant?.webhookUrl) return;

  await webhookDelivery.create({
    data: {
      id: ulid(),
      eventId: event.id,
      merchantId: merchant.id,
      url: merchant.webhookUrl
    }
  });
}

async function createPaymentEvent(
  client: PrismaLike,
  type: string,
  session: any,
  deposit: IndexedDepositInput,
  status: string
) {
  const eventDelegate = delegate(client, "event");
  if (!eventDelegate) return null;

  const payload = eventPayload(type, session, deposit, status);
  const event = await eventDelegate.create({
    data: {
      id: ulid(),
      merchantId: session.merchantId,
      paymentLinkId: session.paymentLinkId,
      type,
      payload
    }
  });

  if (session.merchant) {
    await queueWebhookIfConfigured(client, session.merchant, event, payload);
  }

  return event;
}

async function upsertIndexedDeposit(client: PrismaLike, deposit: IndexedDepositInput, session?: any | null) {
  const indexedUmbraDeposit = delegate(client, "indexedUmbraDeposit");
  if (!indexedUmbraDeposit) {
    return null;
  }

  const blockTime = toDate(deposit.blockTime);
  const data = {
    referencePubkey: deposit.referencePubkey,
    paymentSessionId: session?.id ?? null,
    paymentLinkId: session?.paymentLinkId ?? null,
    merchantId: session?.merchantId ?? null,
    signature: deposit.signature,
    slot: BigInt(deposit.slot),
    blockTime,
    payerWallet: deposit.payerWallet ?? null,
    umbraProgramId: deposit.umbraProgramId,
    mint: deposit.mint ?? null,
    amount: deposit.amountBaseUnits?.toString() ?? null,
    validationStatus: deposit.validationStatus ?? "matched",
    rawTransaction: jsonSafe(deposit.rawTransaction ?? {})
  };

  try {
    return await indexedUmbraDeposit.upsert({
      where: {
        referencePubkey_signature: {
          referencePubkey: deposit.referencePubkey,
          signature: deposit.signature
        }
      },
      create: { id: ulid(), ...data },
      update: data
    });
  } catch {
    const existing = await indexedUmbraDeposit.findFirst?.({
      where: {
        referencePubkey: deposit.referencePubkey,
        signature: deposit.signature
      }
    });
    if (existing) return existing;
    return indexedUmbraDeposit.create({ data: { id: ulid(), ...data } });
  }
}

async function markIndexedDepositStatus(client: PrismaLike, deposit: IndexedDepositInput, validationStatus: string) {
  const indexedUmbraDeposit = delegate(client, "indexedUmbraDeposit");
  if (!indexedUmbraDeposit) return;

  try {
    await indexedUmbraDeposit.update({
      where: {
        referencePubkey_signature: {
          referencePubkey: deposit.referencePubkey,
          signature: deposit.signature
        }
      },
      data: { validationStatus }
    });
  } catch {
    const existing = await indexedUmbraDeposit.findFirst?.({
      where: {
        referencePubkey: deposit.referencePubkey,
        signature: deposit.signature
      }
    });
    if (existing) {
      await indexedUmbraDeposit.update({ where: { id: existing.id }, data: { validationStatus } });
    }
  }
}

function classifyDeposit(
  session: any,
  link: any,
  deposit: IndexedDepositInput
): { status: ReconciliationResult["status"]; eventType: string } {
  const observedAt = toDate(deposit.blockTime) ?? new Date();
  const expectedAmount = amountToBigInt(session.amountBaseUnits ?? session.amount);
  const indexedAmount = amountToBigInt(deposit.amountBaseUnits);

  if (isExpiredAt(session.expiresAt, observedAt) || isExpiredAt(link?.expiresAt, observedAt)) {
    return { status: "late", eventType: "payment.late" };
  }

  if (link && !ACTIVE_LINK_STATUSES.has(link.status)) {
    return { status: "needs_review", eventType: "payment.needs_review" };
  }

  if (expectedAmount !== null && indexedAmount !== null && indexedAmount < expectedAmount) {
    return { status: "needs_review", eventType: "payment.underpaid" };
  }

  return { status: "succeeded", eventType: "payment.succeeded" };
}

export async function reconcileIndexedDeposit(
  deposit: IndexedDepositInput,
  client: PrismaLike = prisma as PrismaLike
): Promise<ReconciliationResult> {
  const paymentSession = delegate(client, "paymentSession");
  if (!paymentSession) {
    await upsertIndexedDeposit(client, deposit, null);
    return { status: "skipped", reason: "PaymentSession model is not available in the generated Prisma client." };
  }

  const session = await paymentSession.findUnique({
    where: { referencePubkey: deposit.referencePubkey },
    include: { paymentLink: true, merchant: true }
  });

  await upsertIndexedDeposit(client, deposit, session);

  if (!session) {
    return { status: "skipped", reason: "No payment session for indexed reference." };
  }

  if (TERMINAL_SESSION_STATUSES.has(session.status)) {
    await markIndexedDepositStatus(client, deposit, "reconciled");
    return { status: session.status, paymentSessionId: session.id };
  }

  const classification = classifyDeposit(session, session.paymentLink, deposit);
  const updatedSession = await paymentSession.update({
    where: { id: session.id },
    data: {
      status: classification.status,
      indexedTxSig: deposit.signature,
      indexedAmount: deposit.amountBaseUnits?.toString() ?? null,
      indexedMint: deposit.mint ?? null,
      indexedAt: new Date(),
      payerWallet: deposit.payerWallet ?? session.payerWallet ?? null
    }
  });

  const paymentLink = delegate(client, "paymentLink");
  if (classification.status === "succeeded" && paymentLink && session.paymentLinkId) {
    const link = session.paymentLink;
    const nextCount = Number(link?.successfulPaymentCount ?? 0) + 1;
    const maxSuccessfulPayments = link?.maxSuccessfulPayments;
    const successfulLinkData = {
      successfulPaymentCount: { increment: 1 },
      paidAmount: deposit.amountBaseUnits?.toString() ?? link?.paidAmount ?? null,
      paidSender: deposit.payerWallet ?? link?.paidSender ?? null,
      paidTxSig: deposit.signature,
      paidAt: toDate(deposit.blockTime) ?? new Date(),
      status:
        typeof maxSuccessfulPayments === "number" && nextCount >= maxSuccessfulPayments ? "paid" : link?.status
    };

    try {
      await paymentLink.update({
        where: { id: session.paymentLinkId },
        data: successfulLinkData
      });
    } catch {
      await paymentLink.update({
        where: { id: session.paymentLinkId },
        data: {
          paidAmount: deposit.amountBaseUnits?.toString() ?? link?.paidAmount ?? null,
          paidSender: deposit.payerWallet ?? link?.paidSender ?? null,
          paidTxSig: deposit.signature,
          paidAt: toDate(deposit.blockTime) ?? new Date(),
          status:
            typeof maxSuccessfulPayments === "number" && nextCount >= maxSuccessfulPayments ? "paid" : link?.status
        }
      });
    }
  }

  const event = await createPaymentEvent(client, classification.eventType, { ...session, ...updatedSession }, deposit, classification.status);
  await markIndexedDepositStatus(client, deposit, "reconciled");

  return {
    status: classification.status,
    paymentSessionId: session.id,
    eventId: event?.id
  };
}

export async function reconcilePendingIndexedDeposits(client: PrismaLike = prisma as PrismaLike, limit = 50) {
  const indexedUmbraDeposit = delegate(client, "indexedUmbraDeposit");
  if (!indexedUmbraDeposit) return { processed: 0, skipped: true };

  const deposits = await indexedUmbraDeposit.findMany({
    where: {
      OR: [{ paymentSessionId: null }, { validationStatus: { in: ["matched", "valid"] } }]
    },
    orderBy: { createdAt: "asc" },
    take: limit
  });

  let processed = 0;
  for (const deposit of deposits) {
    await reconcileIndexedDeposit(
      {
        referencePubkey: deposit.referencePubkey,
        signature: deposit.signature,
        slot: deposit.slot,
        blockTime: deposit.blockTime,
        payerWallet: deposit.payerWallet,
        umbraProgramId: deposit.umbraProgramId,
        mint: deposit.mint,
        amountBaseUnits: deposit.amount,
        validationStatus: deposit.validationStatus,
        rawTransaction: deposit.rawTransaction
      },
      client
    );
    processed += 1;
  }

  return { processed, skipped: false };
}

export async function expireStalePaymentState(client: PrismaLike = prisma as PrismaLike) {
  const now = new Date();
  const paymentSession = delegate(client, "paymentSession");
  const paymentLink = delegate(client, "paymentLink");
  const eventDelegate = delegate(client, "event");

  const result = { sessionsExpired: 0, linksExpired: 0, skipped: !paymentSession && !paymentLink };

  if (paymentSession) {
    const expiredSessions = await paymentSession.findMany({
      where: {
        status: { in: ACTIVE_SESSION_STATUSES },
        expiresAt: { lte: now }
      },
      include: { merchant: true },
      take: 100
    });

    for (const session of expiredSessions) {
      await paymentSession.update({ where: { id: session.id }, data: { status: "expired" } });
      if (eventDelegate) {
        const payload = {
          type: "payment.expired",
          merchant_id: session.merchantId,
          payment_link_id: session.paymentLinkId,
          payment_session_id: session.id,
          reference_pubkey: session.referencePubkey,
          status: "expired"
        };
        const event = await eventDelegate.create({
          data: {
            id: ulid(),
            merchantId: session.merchantId,
            paymentLinkId: session.paymentLinkId,
            type: "payment.expired",
            payload
          }
        });
        await queueWebhookIfConfigured(client, session.merchant, event, payload);
      }
      result.sessionsExpired += 1;
    }
  }

  if (paymentLink) {
    const updated = await paymentLink.updateMany({
      where: {
        status: { in: ["active", "pending"] },
        expiresAt: { lte: now }
      },
      data: { status: "expired" }
    });
    result.linksExpired = updated.count ?? 0;
  }

  return result;
}
