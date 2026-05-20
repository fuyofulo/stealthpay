import { createHmac, timingSafeEqual } from "node:crypto";
import { ulid } from "ulid";
import { prisma } from "./prisma";

type DeliverWebhookArgs = {
  url: string;
  secret: string;
  payload: unknown;
};

type EnqueueAndAttemptArgs = {
  eventId: string;
  merchantId: string;
  url: string;
  secret: string;
  payload: unknown;
};

const MAX_RESPONSE_BODY_CHARS = 4096;
const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000, 24 * 60 * 60_000];

function hmacHex(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function timingSafeStringEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function nextRetryAtForAttempt(attempts: number) {
  if (attempts >= 5) return null;
  const delay = BACKOFF_MS[Math.max(0, Math.min(attempts - 1, BACKOFF_MS.length - 1))];
  return new Date(Date.now() + delay);
}

function truncateResponseBody(body: string) {
  return body.slice(0, MAX_RESPONSE_BODY_CHARS);
}

export function buildSignatureHeader(secret: string, body: string, nowSec = Math.floor(Date.now() / 1000)) {
  const signedPayload = `${nowSec}.${body}`;
  return `t=${nowSec},v1=${hmacHex(secret, signedPayload)}`;
}

export function verifySignatureHeader(
  secret: string,
  body: string,
  header: string | null | undefined,
  toleranceSec = 300
) {
  if (!header) return false;

  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const [key, ...rest] = part.split("=");
      return [key.trim(), rest.join("=").trim()];
    })
  );

  const timestamp = Number(parts.t);
  const signature = parts.v1;
  if (!Number.isFinite(timestamp) || !signature) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > toleranceSec) return false;

  const expected = hmacHex(secret, `${timestamp}.${body}`);
  return timingSafeStringEqual(expected, signature);
}

export async function deliverWebhook({ url, secret, payload }: DeliverWebhookArgs): Promise<{
  statusCode: number;
  responseBody: string;
  durationMs: number;
}> {
  const body = JSON.stringify(payload);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "stealthpay-webhooks/0.1",
        "x-stealthpay-signature": buildSignatureHeader(secret, body)
      },
      body,
      signal: controller.signal
    });
    const responseBody = truncateResponseBody(await response.text());

    return {
      statusCode: response.status,
      responseBody,
      durationMs: Date.now() - startedAt
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function enqueueAndAttempt({ eventId, merchantId, url, secret, payload }: EnqueueAndAttemptArgs) {
  const delivery = await prisma.webhookDelivery.create({
    data: {
      id: ulid(),
      eventId,
      merchantId,
      url
    }
  });

  try {
    const result = await deliverWebhook({ url, secret, payload });
    const attempts = 1;
    const delivered = result.statusCode >= 200 && result.statusCode < 300;

    const updated = await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        attempts,
        statusCode: result.statusCode,
        responseBody: result.responseBody,
        deliveredAt: delivered ? new Date() : null,
        nextRetryAt: delivered ? null : nextRetryAtForAttempt(attempts)
      }
    });

    return {
      delivered,
      statusCode: result.statusCode,
      delivery: updated
    };
  } catch (error) {
    const attempts = 1;
    const updated = await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        attempts,
        responseBody: truncateResponseBody(error instanceof Error ? error.message : "Webhook failed."),
        deliveredAt: null,
        nextRetryAt: nextRetryAtForAttempt(attempts)
      }
    });

    return {
      delivered: false,
      delivery: updated
    };
  }
}

export async function updateDeliveryAfterAttempt(args: {
  deliveryId: string;
  attempts: number;
  result:
    | { ok: true; statusCode: number; responseBody: string }
    | { ok: false; statusCode?: number; responseBody: string };
}) {
  const delivered = args.result.ok;

  return prisma.webhookDelivery.update({
    where: { id: args.deliveryId },
    data: {
      attempts: args.attempts,
      statusCode: args.result.statusCode ?? null,
      responseBody: truncateResponseBody(args.result.responseBody),
      deliveredAt: delivered ? new Date() : null,
      nextRetryAt: delivered ? null : nextRetryAtForAttempt(args.attempts)
    }
  });
}
