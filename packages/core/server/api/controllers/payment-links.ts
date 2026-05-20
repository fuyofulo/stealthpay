import { requireMerchant } from "../../../lib/api-auth";
import { formatPaymentLink } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { prisma } from "../../../lib/prisma";
import { validationOrApiError } from "../errors";
import {
  createPaymentLinkRecord,
  getPublicWebOrigin,
  normalizeLimit,
  type CreatePaymentLinkBody
} from "../payment-link-records";

function isCancellableStatus(status: string) {
  return status === "active" || status === "pending";
}

export async function createPaymentLink(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const body = (await request.json()) as CreatePaymentLinkBody;
    const origin = getPublicWebOrigin(request);
    const paymentLink = await createPaymentLinkRecord(merchant.id, body);
    return Response.json({ paymentLink: formatPaymentLink(paymentLink, origin) }, { status: 201 });
  } catch (error) {
    return validationOrApiError(error);
  }
}

export async function listPaymentLinks(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.trim();
    const limit = normalizeLimit(url.searchParams.get("limit"));
    const cursor = url.searchParams.get("cursor");
    const origin = getPublicWebOrigin(request);
    const cursorDate = cursor ? new Date(cursor) : null;

    if (cursor && (!cursorDate || Number.isNaN(cursorDate.getTime()))) {
      return jsonError("cursor must be an ISO timestamp.", 400);
    }

    const paymentLinks = await prisma.paymentLink.findMany({
      where: {
        merchantId: merchant.id,
        ...(status ? { status } : {}),
        ...(cursorDate ? { createdAt: { lt: cursorDate } } : {})
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1
    });

    const page = paymentLinks.slice(0, limit);
    const next = paymentLinks.length > limit ? page[page.length - 1]?.createdAt.toISOString() : null;

    return Response.json({
      paymentLinks: page.map((paymentLink) => formatPaymentLink(paymentLink, origin)),
      next_cursor: next
    });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function getPaymentLink(request: Request, id: string) {
  try {
    const merchant = await requireMerchant(request);
    const paymentLink = await prisma.paymentLink.findUnique({ where: { id } });

    if (!paymentLink) {
      return jsonError("Payment link not found.", 404);
    }

    if (paymentLink.merchantId !== merchant.id) {
      return jsonError("Payment link belongs to another merchant.", 403);
    }

    return Response.json({ paymentLink: formatPaymentLink(paymentLink, getPublicWebOrigin(request)) });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function cancelPaymentLink(request: Request, id: string) {
  try {
    const merchant = await requireMerchant(request);
    const paymentLink = await prisma.paymentLink.findUnique({ where: { id } });

    if (!paymentLink) {
      return jsonError("Payment link not found.", 404);
    }

    if (paymentLink.merchantId !== merchant.id) {
      return jsonError("Payment link belongs to another merchant.", 403);
    }

    if (paymentLink.status === "cancelled") {
      return Response.json({ paymentLink: formatPaymentLink(paymentLink, getPublicWebOrigin(request)) });
    }

    if (!isCancellableStatus(paymentLink.status)) {
      return Response.json(
        {
          error: "Only active payment links can be cancelled.",
          paymentLink: formatPaymentLink(paymentLink, getPublicWebOrigin(request))
        },
        { status: 409 }
      );
    }

    const updated = await prisma.paymentLink.update({
      where: { id: paymentLink.id },
      data: { status: "cancelled" }
    });

    return Response.json({ paymentLink: formatPaymentLink(updated, getPublicWebOrigin(request)) });
  } catch (error) {
    return normalizeApiError(error);
  }
}
