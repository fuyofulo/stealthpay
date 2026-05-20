import { getPaymentRequest } from "@/server/api/controllers/payment-requests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: { slug: string } }) {
  return getPaymentRequest(request, params.slug);
}
