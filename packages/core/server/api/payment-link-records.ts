import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ulid } from "ulid";
import { parseBaseUnits, parseJsonObject } from "../../lib/api-format";
import { generateLinkId } from "../../lib/link-id";
import { prisma } from "../../lib/prisma";

const SLUG_ALPHABET = "123456789abcdefghjkmnpqrstuvwxyz";

export type CreatePaymentLinkBody = {
  amount?: number | string | null;
  label?: string | null;
  customer_label?: string | null;
  expires_in_seconds?: number | null;
  max_successful_payments?: number | null;
  metadata?: unknown;
};

export function getPublicWebOrigin(request: Request) {
  const configured = process.env.STEALTHPAY_WEB_ORIGIN || process.env.NEXT_PUBLIC_STEALTHPAY_WEB_ORIGIN;
  if (configured) return configured.replace(/\/+$/, "");

  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export function getPublicApiUrl(request: Request, path: string) {
  const configured = process.env.STEALTHPAY_API_ORIGIN;
  if (configured) return `${configured.replace(/\/+$/, "")}${path}`;

  const url = new URL(request.url);
  const origin = `${url.protocol}//${url.host}`;
  const prefix = url.pathname.startsWith("/api/") ? "/api" : "";
  return `${origin}${prefix}${path}`;
}

export function normalizeLimit(value: string | null) {
  if (!value) return 50;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return 50;
  return Math.min(parsed, 200);
}

function randomSlug() {
  const bytes = randomBytes(12);
  let out = "";
  for (const byte of bytes) {
    out += SLUG_ALPHABET[byte % SLUG_ALPHABET.length];
  }
  return out;
}

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function parseExpiresAt(expiresInSeconds: unknown) {
  if (expiresInSeconds === undefined || expiresInSeconds === null) return null;
  if (
    typeof expiresInSeconds !== "number" ||
    !Number.isFinite(expiresInSeconds) ||
    expiresInSeconds <= 0
  ) {
    throw new Error("expires_in_seconds must be a positive number.");
  }

  return new Date(Date.now() + expiresInSeconds * 1000);
}

function parseMaxSuccessfulPayments(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error("max_successful_payments must be a positive integer.");
  }
  return value;
}

export async function createPaymentLinkRecord(merchantId: string, body: CreatePaymentLinkBody) {
  const amount = parseBaseUnits(body.amount);
  const metadata = parseJsonObject(body.metadata);
  const expiresAt = parseExpiresAt(body.expires_in_seconds);
  const maxSuccessfulPayments = parseMaxSuccessfulPayments(body.max_successful_payments);
  const linkId = generateLinkId();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.paymentLink.create({
        data: {
          id: ulid(),
          merchantId,
          linkIdHex: linkId.hex,
          slug: randomSlug(),
          amount,
          label: body.label?.trim() || null,
          customerLabel: body.customer_label?.trim() || null,
          maxSuccessfulPayments,
          expiresAt,
          metadata:
            metadata === null ? Prisma.JsonNull : (metadata as Prisma.InputJsonValue | undefined)
        }
      });
    } catch (error) {
      if (isUniqueConstraintError(error) && attempt < 2) continue;
      throw error;
    }
  }

  throw new Error("Could not generate a unique payment link slug.");
}
