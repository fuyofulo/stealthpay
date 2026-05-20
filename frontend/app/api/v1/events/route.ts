import { createPaymentEvent, listPaymentEvents } from "@/server/api/controllers/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = listPaymentEvents;
export const POST = createPaymentEvent;
