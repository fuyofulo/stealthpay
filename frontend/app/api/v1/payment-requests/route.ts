import { createPaymentRequest } from "@/server/api/controllers/payment-requests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createPaymentRequest;
