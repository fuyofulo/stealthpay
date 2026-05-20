import { createPaymentLink, listPaymentLinks } from "@/server/api/controllers/payment-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = listPaymentLinks;
export const POST = createPaymentLink;
