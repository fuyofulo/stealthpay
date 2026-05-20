// Bearer-token auth for /api/v1/* routes.

import type { Merchant } from "@prisma/client";
import { hashBrowserSessionToken } from "./browser-session";
import { hashApiKey } from "./api-keys";
import { prisma } from "./prisma";

const BEARER_PREFIX = "Bearer ";
const BROWSER_SESSION_COOKIE = "stealthpay_browser_session";

export class ApiAuthError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

export function getApiKeyFromRequest(request: Request): string | null {
  const auth = request.headers.get("authorization") || request.headers.get("Authorization");
  if (!auth || !auth.startsWith(BEARER_PREFIX)) return null;
  const key = auth.slice(BEARER_PREFIX.length).trim();
  return key || null;
}

function getCookieFromRequest(request: Request, name: string): string | null {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Returns the merchant row, or throws ApiAuthError(401). */
export async function requireMerchant(request: Request): Promise<Merchant> {
  const apiKey = getApiKeyFromRequest(request);
  if (!apiKey) {
    const browserSession = getCookieFromRequest(request, BROWSER_SESSION_COOKIE);
    if (!browserSession) {
      throw new ApiAuthError(401, "Missing or invalid Authorization header or browser session.");
    }

    const tokenHash = hashBrowserSessionToken(browserSession);
    const session = await prisma.merchantBrowserSession.findUnique({
      where: { tokenHash },
      include: { merchant: true }
    });

    if (!session || session.expiresAt <= new Date()) {
      throw new ApiAuthError(401, "Browser session expired. Sign in again.");
    }

    void prisma.merchantBrowserSession.update({
      where: { tokenHash },
      data: { lastUsedAt: new Date() }
    });

    return session.merchant;
  }
  const hash = hashApiKey(apiKey);
  const merchant = await prisma.merchant.findUnique({ where: { apiKeyHash: hash } });
  if (!merchant) {
    throw new ApiAuthError(401, "Unknown or revoked API key.");
  }
  return merchant;
}

/**
 * Wrap a route handler with auth + error normalization. Routes can still
 * `throw new ApiAuthError(403, "...")` to short-circuit with a clean JSON
 * response.
 */
export async function withMerchant<T>(
  request: Request,
  handler: (merchant: Merchant) => Promise<Response>
): Promise<Response> {
  try {
    const merchant = await requireMerchant(request);
    return await handler(merchant);
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return Response.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("API handler error:", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Internal error." },
      { status: 500 }
    );
  }
}
