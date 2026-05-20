import { requireMerchant } from "../../../lib/api-auth";
import { formatWebhookDelivery } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { prisma } from "../../../lib/prisma";
import { deliverWebhook, updateDeliveryAfterAttempt } from "../../../lib/webhooks";

function normalizeLimit(value: string | null) {
  if (!value) return 50;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return 50;
  return Math.min(parsed, 200);
}

export async function listWebhookDeliveries(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.trim();
    const limit = normalizeLimit(url.searchParams.get("limit"));

    const statusWhere =
      status === "pending"
        ? { deliveredAt: null, attempts: { lt: 5 } }
        : status === "delivered"
          ? { deliveredAt: { not: null } }
          : status === "failed"
            ? { deliveredAt: null, attempts: { gte: 5 } }
            : status
              ? null
              : {};

    if (statusWhere === null) {
      return jsonError("status must be pending, delivered, or failed.", 400);
    }

    const deliveries = await prisma.webhookDelivery.findMany({
      where: {
        merchantId: merchant.id,
        ...statusWhere
      },
      orderBy: { createdAt: "desc" },
      take: limit
    });

    return Response.json({ webhookDeliveries: deliveries.map(formatWebhookDelivery) });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function retryWebhookDelivery(request: Request, id: string) {
  try {
    const merchant = await requireMerchant(request);
    const delivery = await prisma.webhookDelivery.findUnique({
      where: { id },
      include: { event: true }
    });

    if (!delivery) {
      return jsonError("Webhook delivery not found.", 404);
    }

    if (delivery.merchantId !== merchant.id) {
      return jsonError("Webhook delivery belongs to another merchant.", 403);
    }

    const attempts = delivery.attempts + 1;
    let updated;

    try {
      const result = await deliverWebhook({
        url: delivery.url,
        secret: merchant.webhookSecret,
        payload: delivery.event.payload
      });

      updated = await updateDeliveryAfterAttempt({
        deliveryId: delivery.id,
        attempts,
        result: {
          ok: result.statusCode >= 200 && result.statusCode < 300,
          statusCode: result.statusCode,
          responseBody: result.responseBody
        }
      });
    } catch (error) {
      updated = await updateDeliveryAfterAttempt({
        deliveryId: delivery.id,
        attempts,
        result: {
          ok: false,
          responseBody: error instanceof Error ? error.message : "Webhook retry failed."
        }
      });
    }

    return Response.json({ webhookDelivery: formatWebhookDelivery(updated) });
  } catch (error) {
    return normalizeApiError(error);
  }
}
