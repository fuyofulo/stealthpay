import { getPaymentLink } from "@/server/api/controllers/payment-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: { id: string } }) {
  return getPaymentLink(request, params.id);
}
