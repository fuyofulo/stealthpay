import { ApiAuthError } from "./api-auth";

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export function normalizeApiError(error: unknown) {
  if (error instanceof ApiAuthError) {
    return jsonError(error.message, error.statusCode);
  }

  if (error instanceof Error) {
    return jsonError(error.message, 500);
  }

  return jsonError("Internal error.", 500);
}
