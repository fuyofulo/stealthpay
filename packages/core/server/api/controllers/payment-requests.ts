import { requireMerchant } from "../../../lib/api-auth";
import { formatPaymentLink } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { formatPaymentRequest } from "../../../lib/payment-request";
import { prisma } from "../../../lib/prisma";
import { validationOrApiError } from "../errors";
import {
  createPaymentLinkRecord,
  getPublicApiUrl,
  getPublicWebOrigin,
  type CreatePaymentLinkBody
} from "../payment-link-records";

function isExpired(expiresAt: Date | null) {
  return expiresAt ? expiresAt <= new Date() : false;
}

function isPayableStatus(status: string) {
  return status === "active" || status === "pending";
}

function paymentRequestUrl(request: Request, slug: string) {
  return getPublicApiUrl(request, `/v1/payment-requests/${encodeURIComponent(slug)}`);
}

export async function createPaymentRequest(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const body = (await request.json()) as CreatePaymentLinkBody;
    const paymentLink = await createPaymentLinkRecord(merchant.id, body);
    const paymentLinkWithMerchant = {
      ...paymentLink,
      merchant: {
        walletPubkey: merchant.walletPubkey,
        label: merchant.label
      }
    };
    const webOrigin = getPublicWebOrigin(request);

    return Response.json(
      {
        paymentLink: formatPaymentLink(paymentLink, webOrigin),
        paymentRequest: formatPaymentRequest(paymentLinkWithMerchant, {
          webOrigin,
          apiUrl: paymentRequestUrl(request, paymentLink.slug)
        })
      },
      { status: 201 }
    );
  } catch (error) {
    return validationOrApiError(error);
  }
}

export async function getPaymentRequest(request: Request, slug: string) {
  try {
    const paymentLink = await prisma.paymentLink.findUnique({
      where: { slug },
      include: {
        merchant: {
          select: {
            walletPubkey: true,
            label: true
          }
        }
      }
    });

    if (!paymentLink) {
      return jsonError("Payment request not found.", 404);
    }

    if (isExpired(paymentLink.expiresAt)) {
      return Response.json(
        {
          error: "Payment request has expired.",
          paymentRequest: formatPaymentRequest(paymentLink, {
            webOrigin: getPublicWebOrigin(request),
            apiUrl: paymentRequestUrl(request, paymentLink.slug)
          })
        },
        { status: 410 }
      );
    }

    if (!isPayableStatus(paymentLink.status)) {
      return Response.json(
        {
          error: `Payment request is ${paymentLink.status}.`,
          paymentRequest: formatPaymentRequest(paymentLink, {
            webOrigin: getPublicWebOrigin(request),
            apiUrl: paymentRequestUrl(request, paymentLink.slug)
          })
        },
        { status: 409 }
      );
    }

    return Response.json({
      paymentRequest: formatPaymentRequest(paymentLink, {
        webOrigin: getPublicWebOrigin(request),
        apiUrl: paymentRequestUrl(request, paymentLink.slug)
      })
    });
  } catch (error) {
    return normalizeApiError(error);
  }
}
