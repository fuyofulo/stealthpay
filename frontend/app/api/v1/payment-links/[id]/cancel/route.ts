import { cancelPaymentLink } from "@/server/api/controllers/payment-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request, { params }: { params: { id: string } }) {
  return cancelPaymentLink(request, params.id);
}
