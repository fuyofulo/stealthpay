import { Prisma } from "@prisma/client";
import { reconcileIndexedDeposit } from "../../../lib/reconciliation";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { prisma } from "../../../lib/prisma";
import { validationOrApiError } from "../errors";

type IndexedDepositBody = {
  reference_pubkey?: string;
  signature?: string;
  slot?: string | number;
  block_time?: string | number | null;
  payer_wallet?: string | null;
  umbra_program_id?: string;
  mint?: string | null;
  amount?: string | number | null;
  amount_base_units?: string | number | null;
  validation_status?: string;
  raw_transaction?: unknown;
};

const ACTIVE_SESSION_STATUSES = ["created", "submitted", "indexed"];
const DEFAULT_ACTIVE_REFERENCE_LIMIT = 5_000;

function internalToken() {
  return process.env.STEALTHPAY_INTERNAL_TOKEN ?? process.env.CONTROL_PLANE_SERVICE_TOKEN ?? null;
}

function bearerToken(request: Request) {
  const value = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (!value?.startsWith("Bearer ")) return null;
  return value.slice("Bearer ".length).trim() || null;
}

function requireInternalAuth(request: Request) {
  const expected = internalToken();
  if (!expected) return null;

  const supplied = request.headers.get("x-service-token") ?? bearerToken(request);
  if (supplied === expected) return null;

  return jsonError("Missing or invalid internal service token.", 401);
}

function referenceLimit(request: Request) {
  const parsed = Number(new URL(request.url).searchParams.get("limit"));
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_ACTIVE_REFERENCE_LIMIT;
  return Math.min(Math.floor(parsed), 50_000);
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  return value.trim();
}

function requiredSlot(value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value.toString();
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new Error("slot must be a non-negative integer.");
}

function optionalAmount(value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value.toString();
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new Error("amount must be a non-negative integer string in base units.");
}

export async function listActiveIndexerReferences(request: Request) {
  const authError = requireInternalAuth(request);
  if (authError) return authError;

  try {
    const sessions = await prisma.paymentSession.findMany({
      where: {
        status: { in: ACTIVE_SESSION_STATUSES },
        expiresAt: { gt: new Date() }
      },
      select: {
        id: true,
        referencePubkey: true,
        paymentLinkId: true,
        merchantId: true,
        amount: true,
        expiresAt: true,
        status: true,
        createdAt: true
      },
      orderBy: { createdAt: "asc" },
      take: referenceLimit(request)
    });

    return Response.json({
      generated_at: new Date().toISOString(),
      count: sessions.length,
      references: sessions.map((session) => ({
        reference_pubkey: session.referencePubkey,
        payment_session_id: session.id,
        payment_link_id: session.paymentLinkId,
        merchant_id: session.merchantId,
        amount: session.amount?.toString() ?? null,
        expires_at: session.expiresAt.toISOString(),
        status: session.status
      }))
    });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function ingestIndexedUmbraDeposit(request: Request) {
  const authError = requireInternalAuth(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as IndexedDepositBody;
    const result = await reconcileIndexedDeposit({
      referencePubkey: requiredString(body.reference_pubkey, "reference_pubkey"),
      signature: requiredString(body.signature, "signature"),
      slot: requiredSlot(body.slot),
      blockTime: body.block_time ?? null,
      payerWallet: body.payer_wallet ?? null,
      umbraProgramId: requiredString(body.umbra_program_id, "umbra_program_id"),
      mint: body.mint ?? null,
      amountBaseUnits: optionalAmount(body.amount_base_units ?? body.amount),
      validationStatus: body.validation_status ?? "matched",
      rawTransaction: body.raw_transaction ?? {}
    });

    return Response.json({
      status: result.status,
      reason: result.reason,
      payment_session_id: result.paymentSessionId,
      event_id: result.eventId
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return jsonError(error.message, 400);
    }
    return validationOrApiError(error);
  }
}
