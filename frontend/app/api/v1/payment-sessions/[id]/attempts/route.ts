import { handleApiRequest } from "@/server/api/router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handleApiRequest;
