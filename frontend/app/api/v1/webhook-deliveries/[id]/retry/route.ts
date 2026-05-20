import { retryWebhookDelivery } from "@/server/api/controllers/webhook-deliveries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request, { params }: { params: { id: string } }) {
  return retryWebhookDelivery(request, params.id);
}
