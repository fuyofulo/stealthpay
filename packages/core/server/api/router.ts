import { createPaymentEvent, listPaymentEvents } from "./controllers/events";
import {
  ingestIndexedUmbraDeposit,
  listActiveIndexerReferences
} from "./controllers/internal-indexer";
import { createMerchant, getMerchant, updateMerchant } from "./controllers/merchants";
import {
  cancelPaymentLink,
  createPaymentLink,
  getPaymentLink,
  listPaymentLinks
} from "./controllers/payment-links";
import { createPaymentRequest, getPaymentRequest } from "./controllers/payment-requests";
import {
  createPaymentAttempt,
  createPaymentSession,
  getPaymentSession
} from "./controllers/payment-sessions";
import {
  listWebhookDeliveries,
  retryWebhookDelivery
} from "./controllers/webhook-deliveries";

type RouteMatch = {
  pathname: string;
  method: string;
};

function apiPath(pathname: string) {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized.startsWith("/api/")) {
    return normalized.slice(4);
  }
  return normalized;
}

function matchId(pathname: string, pattern: RegExp) {
  const match = pattern.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function methodNotAllowed() {
  return Response.json({ error: "Method not allowed." }, { status: 405 });
}

function route({ pathname, method }: RouteMatch, request: Request) {
  if (pathname === "/healthz" || pathname === "/v1/health") {
    if (method === "GET") return Response.json({ ok: true, service: "stealthpay-api" });
    return methodNotAllowed();
  }

  if (pathname === "/internal/indexer/active-references") {
    if (method === "GET") return listActiveIndexerReferences(request);
    return methodNotAllowed();
  }

  if (pathname === "/internal/indexer/umbra-deposits") {
    if (method === "POST") return ingestIndexedUmbraDeposit(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/merchants") {
    if (method === "POST") return createMerchant(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/merchants/me") {
    if (method === "GET") return getMerchant(request);
    if (method === "PATCH") return updateMerchant(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/payment-links") {
    if (method === "GET") return listPaymentLinks(request);
    if (method === "POST") return createPaymentLink(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/payment-requests") {
    if (method === "POST") return createPaymentRequest(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/payment-sessions") {
    if (method === "POST") return createPaymentSession(request);
    return methodNotAllowed();
  }

  const paymentSessionAttemptId = matchId(
    pathname,
    /^\/v1\/payment-sessions\/([^/]+)\/attempts$/
  );
  if (paymentSessionAttemptId) {
    if (method === "POST") return createPaymentAttempt(request, paymentSessionAttemptId);
    return methodNotAllowed();
  }

  const paymentSessionId = matchId(pathname, /^\/v1\/payment-sessions\/([^/]+)$/);
  if (paymentSessionId) {
    if (method === "GET") return getPaymentSession(request, paymentSessionId);
    return methodNotAllowed();
  }

  const paymentRequestSlug = matchId(pathname, /^\/v1\/payment-requests\/([^/]+)$/);
  if (paymentRequestSlug) {
    if (method === "GET") return getPaymentRequest(request, paymentRequestSlug);
    return methodNotAllowed();
  }

  const paymentLinkId = matchId(pathname, /^\/v1\/payment-links\/([^/]+)$/);
  if (paymentLinkId) {
    if (method === "GET") return getPaymentLink(request, paymentLinkId);
    return methodNotAllowed();
  }

  const paymentLinkCancelId = matchId(pathname, /^\/v1\/payment-links\/([^/]+)\/cancel$/);
  if (paymentLinkCancelId) {
    if (method === "POST") return cancelPaymentLink(request, paymentLinkCancelId);
    return methodNotAllowed();
  }

  if (pathname === "/v1/events") {
    if (method === "GET") return listPaymentEvents(request);
    if (method === "POST") return createPaymentEvent(request);
    return methodNotAllowed();
  }

  if (pathname === "/v1/webhook-deliveries") {
    if (method === "GET") return listWebhookDeliveries(request);
    return methodNotAllowed();
  }

  const webhookDeliveryRetryId = matchId(
    pathname,
    /^\/v1\/webhook-deliveries\/([^/]+)\/retry$/
  );
  if (webhookDeliveryRetryId) {
    if (method === "POST") return retryWebhookDelivery(request, webhookDeliveryRetryId);
    return methodNotAllowed();
  }

  return Response.json({ error: "Not found." }, { status: 404 });
}

export async function handleApiRequest(request: Request) {
  const url = new URL(request.url);
  return route(
    {
      pathname: apiPath(url.pathname),
      method: request.method.toUpperCase()
    },
    request
  );
}
