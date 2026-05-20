import { Prisma } from "@prisma/client";
import { Keypair, PublicKey } from "@solana/web3.js";
import { ulid } from "ulid";
import { formatPaymentSession, parseBaseUnits } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { formatPaymentSessionRequest } from "../../../lib/payment-request";
import { prisma } from "../../../lib/prisma";
import { validationOrApiError } from "../errors";
import { getPublicApiUrl, getPublicWebOrigin } from "../payment-link-records";

const DEFAULT_SESSION_TTL_SECONDS = 15 * 60;

type CreatePaymentSessionBody = {
  slug?: string;
  amount?: number | string | null;
};

type CreatePaymentAttemptBody = {
  payer_wallet?: string;
  signatures?: unknown;
  amount?: number | string | null;
};

function paymentSessionTtlSeconds() {
  const configured = Number(process.env.PAYMENT_SESSION_TTL_SECONDS ?? DEFAULT_SESSION_TTL_SECONDS);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_SESSION_TTL_SECONDS;
  return configured;
}

function isPayableStatus(status: string) {
  return status === "active" || status === "pending";
}

function isExpired(expiresAt: Date | null) {
  return expiresAt ? expiresAt <= new Date() : false;
}

function isPositiveBaseUnits(value: string) {
  return BigInt(value) > 0n;
}

function generateReferencePubkey() {
  return Keypair.generate().publicKey.toBase58();
}

function validatePubkey(value: string, fieldName: string) {
  try {
    return new PublicKey(value).toBase58();
  } catch {
    throw new Error(`${fieldName} must be a valid Solana public key.`);
  }
}

function normalizeSignatures(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error("signatures must be an array of transaction signatures.");
  }

  const signatures = value
    .map((signature) => (typeof signature === "string" ? signature.trim() : ""))
    .filter(Boolean);

  if (!signatures.length) {
    throw new Error("signatures must include at least one transaction signature.");
  }

  return Array.from(new Set(signatures));
}

function paymentSessionApiUrl(request: Request, sessionId: string) {
  return getPublicApiUrl(request, `/v1/payment-sessions/${encodeURIComponent(sessionId)}`);
}

function paymentLinkUnavailableResponse(status: string, expiresAt: Date | null) {
  if (isExpired(expiresAt)) {
    return jsonError("Payment link has expired.", 410);
  }

  return jsonError(`Payment link is ${status}.`, 409);
}

async function createSessionWithReference(input: {
  slug: string;
  amount: string;
  expiresAt: Date;
}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const referencePubkey = generateReferencePubkey();

      return await prisma.$transaction(async (tx) => {
        const paymentLink = await tx.paymentLink.findUnique({
          where: { slug: input.slug },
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
          return { kind: "missing" as const };
        }

        if (!isPayableStatus(paymentLink.status) || isExpired(paymentLink.expiresAt)) {
          return {
            kind: "unavailable" as const,
            status: paymentLink.status,
            expiresAt: paymentLink.expiresAt
          };
        }

        if (
          paymentLink.maxSuccessfulPayments !== null &&
          paymentLink.successfulPaymentCount >= paymentLink.maxSuccessfulPayments
        ) {
          return { kind: "unavailable" as const, status: "paid", expiresAt: paymentLink.expiresAt };
        }

        const fixedAmount = paymentLink.amount?.toString() ?? null;
        if (fixedAmount !== null && fixedAmount !== input.amount) {
          return { kind: "amount-mismatch" as const, expectedAmount: fixedAmount };
        }

        const paymentSession = await tx.paymentSession.create({
          data: {
            id: ulid(),
            merchantId: paymentLink.merchantId,
            paymentLinkId: paymentLink.id,
            referencePubkey,
            amount: input.amount,
            expiresAt: input.expiresAt,
            status: "created"
          },
          include: {
            paymentLink: {
              include: {
                merchant: {
                  select: {
                    walletPubkey: true,
                    label: true
                  }
                }
              }
            }
          }
        });

        return { kind: "created" as const, paymentSession };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002" &&
        attempt < 2
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("Could not generate a unique payment session reference.");
}

export async function createPaymentSession(request: Request) {
  try {
    const body = (await request.json()) as CreatePaymentSessionBody;
    const slug = body.slug?.trim();

    if (!slug) {
      return jsonError("slug is required.", 400);
    }

    const amount = parseBaseUnits(body.amount);
    if (!amount || !isPositiveBaseUnits(amount)) {
      return jsonError("amount must be a positive integer string in base units.", 400);
    }

    const expiresAt = new Date(Date.now() + paymentSessionTtlSeconds() * 1000);
    const result = await createSessionWithReference({ slug, amount, expiresAt });

    if (result.kind === "missing") {
      return jsonError("Payment link not found.", 404);
    }

    if (result.kind === "unavailable") {
      return paymentLinkUnavailableResponse(result.status, result.expiresAt);
    }

    if (result.kind === "amount-mismatch") {
      return Response.json(
        {
          error: "Payment amount does not match this fixed-amount link.",
          expected_amount: result.expectedAmount
        },
        { status: 400 }
      );
    }

    return Response.json(
      {
        paymentSession: formatPaymentSession(result.paymentSession),
        paymentRequest: formatPaymentSessionRequest(result.paymentSession, {
          webOrigin: getPublicWebOrigin(request),
          apiUrl: paymentSessionApiUrl(request, result.paymentSession.id)
        })
      },
      { status: 201 }
    );
  } catch (error) {
    return validationOrApiError(error);
  }
}

export async function getPaymentSession(_request: Request, id: string) {
  try {
    const paymentSession = await prisma.paymentSession.findUnique({ where: { id } });

    if (!paymentSession) {
      return jsonError("Payment session not found.", 404);
    }

    return Response.json({ paymentSession: formatPaymentSession(paymentSession) });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function createPaymentAttempt(request: Request, id: string) {
  try {
    const body = (await request.json()) as CreatePaymentAttemptBody;
    const payerWallet = body.payer_wallet
      ? validatePubkey(body.payer_wallet.trim(), "payer_wallet")
      : null;
    const signatures = normalizeSignatures(body.signatures);
    const amount = parseBaseUnits(body.amount);

    const result = await prisma.$transaction(async (tx) => {
      const paymentSession = await tx.paymentSession.findUnique({
        where: { id },
        include: { paymentLink: true }
      });

      if (!paymentSession) {
        return { kind: "missing" as const };
      }

      await tx.paymentAttempt.create({
        data: {
          id: ulid(),
          paymentSessionId: paymentSession.id,
          payerWallet,
          signatures: signatures as Prisma.InputJsonValue,
          amount,
          rawPayload: body as Prisma.InputJsonValue
        }
      });

      const shouldMarkSubmitted = paymentSession.status === "created";
      const updated = shouldMarkSubmitted
        ? await tx.paymentSession.update({
            where: { id: paymentSession.id },
            data: {
              status: "submitted",
              payerWallet
            }
          })
        : paymentSession;

      if (shouldMarkSubmitted) {
        await tx.event.create({
          data: {
            id: ulid(),
            merchantId: paymentSession.merchantId,
            paymentLinkId: paymentSession.paymentLinkId,
            type: "payment.submitted",
            payload: {
              payment_session_id: paymentSession.id,
              payment_link_id: paymentSession.paymentLinkId,
              reference_pubkey: paymentSession.referencePubkey,
              payer_wallet: payerWallet,
              signatures,
              amount: amount?.toString() ?? paymentSession.amount?.toString() ?? null,
              status: "submitted"
            } as Prisma.InputJsonValue
          }
        });
      }

      return { kind: "created" as const, paymentSession: updated };
    });

    if (result.kind === "missing") {
      return jsonError("Payment session not found.", 404);
    }

    return Response.json({ paymentSession: formatPaymentSession(result.paymentSession) });
  } catch (error) {
    return validationOrApiError(error);
  }
}
