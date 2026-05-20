import { listWebhookDeliveries } from "@/server/api/controllers/webhook-deliveries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = listWebhookDeliveries;
