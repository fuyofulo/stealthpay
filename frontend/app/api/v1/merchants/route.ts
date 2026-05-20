import { createMerchant } from "@/server/api/controllers/merchants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createMerchant;
