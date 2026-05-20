import { getMerchant, updateMerchant } from "@/server/api/controllers/merchants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = getMerchant;
export const PATCH = updateMerchant;
