import { ApiAuthError } from "../../lib/api-auth";
import { jsonError, normalizeApiError } from "../../lib/api-response";

export function validationOrApiError(error: unknown) {
  if (error instanceof ApiAuthError) {
    return normalizeApiError(error);
  }

  if (error instanceof Error) {
    return jsonError(error.message, 400);
  }

  return normalizeApiError(error);
}
