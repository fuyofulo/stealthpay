import { Prisma } from "@prisma/client";
import { ulid } from "ulid";
import { requireMerchant } from "../../../lib/api-auth";
import { formatEvent, formatPaymentLink, parseBaseUnits } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { prisma } from "../../../lib/prisma";
import { enqueueAndAttempt } from "../../../lib/webhooks";
import { validationOrApiError } from "../errors";

type CreateEventBody = {
  linkIdHex?: string;
  amount?: number | string;
  senderPubkey?: string;
  txSignature?: string;
  timestamp?: number;
};

function validateLinkIdHex(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error("linkIdHex must be a 64-character hex string.");
  }
  return value.toLowerCase();
}

function normalizeLimit(value: string | null) {
  if (!value) return 50;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return 50;
  return Math.min(parsed, 200);
}

function isLegacyPayableStatus(status: string) {
  return status === "active" || status === "pending";
}

export async function createPaymentEvent(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const body = (await request.json()) as CreateEventBody;
    const linkIdHex = validateLinkIdHex(body.linkIdHex);
    const amount = parseBaseUnits(body.amount);
    const senderPubkey = body.senderPubkey?.trim();
    const txSignature = body.txSignature?.trim();
    const paidAt =
      typeof body.timestamp === "number" && Number.isFinite(body.timestamp)
        ? new Date(body.timestamp)
        : new Date();

    if (amount === null) {
      return jsonError("amount is required.", 400);
    }
    if (!senderPubkey) {
      return jsonError("senderPubkey is required.", 400);
    }
    if (!txSignature) {
      return jsonError("txSignature is required.", 400);
    }
    if (Number.isNaN(paidAt.getTime())) {
      return jsonError("timestamp must be milliseconds since epoch.", 400);
    }

    const payload = {
      linkIdHex,
      amount: amount.toString(),
      senderPubkey,
      txSignature,
      timestamp: paidAt.getTime()
    };

    const result = await prisma.$transaction(async (tx) => {
      const paymentLink = await tx.paymentLink.findFirst({
        where: { merchantId: merchant.id, linkIdHex }
      });

      if (!paymentLink) {
        return { kind: "missing" as const };
      }

      if (!isLegacyPayableStatus(paymentLink.status)) {
        return { kind: "already-settled" as const, paymentLink };
      }

      const updated = await tx.paymentLink.update({
        where: { id: paymentLink.id },
        data: {
          status: "paid",
          paidAmount: amount,
          paidSender: senderPubkey,
          paidTxSig: txSignature,
          paidAt,
          successfulPaymentCount: { increment: 1 }
        }
      });

      const event = await tx.event.create({
        data: {
          id: ulid(),
          merchantId: merchant.id,
          paymentLinkId: paymentLink.id,
          type: "payment.succeeded",
          payload: payload as Prisma.InputJsonValue
        }
      });

      return { kind: "created" as const, paymentLink: updated, event };
    });

    if (result.kind === "missing") {
      return jsonError("Payment link not found for linkIdHex.", 404);
    }

    if (result.kind === "already-settled") {
      return Response.json(
        {
          error: "Payment link is already settled.",
          paymentLink: formatPaymentLink(result.paymentLink)
        },
        { status: 409 }
      );
    }

    if (merchant.webhookUrl) {
      await enqueueAndAttempt({
        eventId: result.event.id,
        merchantId: merchant.id,
        url: merchant.webhookUrl,
        secret: merchant.webhookSecret,
        payload: formatEvent(result.event)
      });
    }

    return Response.json({
      paymentLink: formatPaymentLink(result.paymentLink),
      eventId: result.event.id
    });
  } catch (error) {
    return validationOrApiError(error);
  }
}

export async function listPaymentEvents(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const url = new URL(request.url);
    const limit = normalizeLimit(url.searchParams.get("limit"));
    const type = url.searchParams.get("type")?.trim();
    const since = url.searchParams.get("since");
    const sinceDate = since ? new Date(Number(since)) : null;

    if (since && (!sinceDate || Number.isNaN(sinceDate.getTime()))) {
      return jsonError("since must be milliseconds since epoch.", 400);
    }

    const events = await prisma.event.findMany({
      where: {
        merchantId: merchant.id,
        ...(type ? { type } : {}),
        ...(sinceDate ? { createdAt: { gte: sinceDate } } : {})
      },
      orderBy: { createdAt: "desc" },
      take: limit
    });

    return Response.json({ events: events.map(formatEvent) });
  } catch (error) {
    return normalizeApiError(error);
  }
}
