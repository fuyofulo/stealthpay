import { ulid } from "ulid";
import { generateBrowserSessionToken } from "../../../lib/browser-session";
import { generateApiKey, generateWebhookSecret } from "../../../lib/api-keys";
import { requireMerchant } from "../../../lib/api-auth";
import { formatMerchant } from "../../../lib/api-format";
import { jsonError, normalizeApiError } from "../../../lib/api-response";
import { prisma } from "../../../lib/prisma";
import type { SiwsProof } from "../../../lib/siws";
import { verifySiwsProof } from "../../../lib/siws-verify";

type CreateMerchantBody = {
  wallet_pubkey?: string;
  label?: string;
  siws?: SiwsProof;
};

type UpdateMerchantBody = {
  label?: string | null;
  webhook_url?: string | null;
  rotate_webhook_secret?: boolean;
};

function getExpectedSiwsDomain(request: Request) {
  const configured =
    process.env.STEALTHPAY_WEB_ORIGIN ||
    process.env.NEXT_PUBLIC_STEALTHPAY_WEB_ORIGIN ||
    process.env.STEALTHPAY_API_ORIGIN;

  if (configured) {
    return new URL(configured).host;
  }

  return new URL(request.url).host;
}

function normalizeWebhookUrl(value: unknown) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new Error("webhook_url must be a URL string or null.");
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("webhook_url must use http or https.");
  }

  return parsed.toString();
}

function browserSessionCookie(token: string) {
  const maxAgeSeconds = 60 * 60 * 24 * 30;
  return [
    `stealthpay_browser_session=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`
  ].join("; ");
}

export async function createMerchant(request: Request) {
  try {
    const body = (await request.json()) as CreateMerchantBody;
    const walletPubkey = body.wallet_pubkey?.trim();

    if (!walletPubkey) {
      return jsonError("wallet_pubkey is required.", 400);
    }

    let verified;
    try {
      verified = verifySiwsProof(body.siws, getExpectedSiwsDomain(request), "signup-merchant");
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : "Sign-in verification failed.", 401);
    }

    if (verified.address !== walletPubkey) {
      return jsonError("Signed wallet does not match wallet_pubkey.", 403);
    }

    const existing = await prisma.merchant.findUnique({ where: { walletPubkey } });
    if (existing) {
      return jsonError(
        "Wallet already registered. Use /api/v1/merchants/me with your existing API key.",
        409
      );
    }

    const apiKey = generateApiKey();
    const webhookSecret = generateWebhookSecret();
    const browserSession = generateBrowserSessionToken();
    const merchant = await prisma.merchant.create({
      data: {
        id: ulid(),
        walletPubkey,
        label: body.label?.trim() || null,
        apiKeyHash: apiKey.hash,
        webhookSecret
      }
    });
    await prisma.merchantBrowserSession.create({
      data: {
        id: ulid(),
        merchantId: merchant.id,
        tokenHash: browserSession.hash,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30)
      }
    });

    const response = Response.json(
      {
        merchant: formatMerchant(merchant),
        api_key: apiKey.key,
        webhook_secret: webhookSecret,
        note: "api_key is shown once. Store it now; Stealthpay only keeps its hash."
      },
      { status: 201 }
    );
    response.headers.set("set-cookie", browserSessionCookie(browserSession.token));
    return response;
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not create merchant.", 500);
  }
}

export async function getMerchant(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    return Response.json({ merchant: formatMerchant(merchant) });
  } catch (error) {
    return normalizeApiError(error);
  }
}

export async function updateMerchant(request: Request) {
  try {
    const merchant = await requireMerchant(request);
    const body = (await request.json()) as UpdateMerchantBody;
    const data: {
      label?: string | null;
      webhookUrl?: string | null;
      webhookSecret?: string;
    } = {};
    let rotatedWebhookSecret: string | null = null;

    if ("label" in body) {
      data.label = body.label?.trim() || null;
    }

    if ("webhook_url" in body) {
      const nextWebhookUrl = normalizeWebhookUrl(body.webhook_url);
      if (nextWebhookUrl !== merchant.webhookUrl) {
        rotatedWebhookSecret = generateWebhookSecret();
        data.webhookUrl = nextWebhookUrl;
        data.webhookSecret = rotatedWebhookSecret;
      }
    }

    if (body.rotate_webhook_secret) {
      rotatedWebhookSecret = generateWebhookSecret();
      data.webhookSecret = rotatedWebhookSecret;
    }

    if (!Object.keys(data).length) {
      return jsonError("No supported fields supplied.", 400);
    }

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data
    });

    return Response.json({
      merchant: formatMerchant(updated),
      webhook_secret: rotatedWebhookSecret
    });
  } catch (error) {
    return normalizeApiError(error);
  }
}
