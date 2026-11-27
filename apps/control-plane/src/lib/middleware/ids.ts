import { ObjectId } from "mongodb";

/**
 * Expect string IDs from session/API; convert to ObjectId for DB use.
 * Use this at the boundary before any membership or user query.
 */
function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Normalize user ID to ObjectId for DB queries. Session/API always provide string;
 * we convert once and use ObjectId everywhere when saving/querying.
 * Returns 401 Response if the value is not a valid 24-char hex ObjectId string.
 */
export function parseUserId(userId: string | ObjectId): ObjectId | Response {
  if (userId instanceof ObjectId) {
    return userId;
  }
  const str = typeof userId === "string" ? userId : String(userId);
  if (!str || !ObjectId.isValid(str)) {
    return errorResponse("Invalid user session", "INVALID_USER_ID", 401);
  }
  return new ObjectId(str);
}

/**
 * Normalize org/entity ID string to ObjectId for DB use.
 */
export function parseObjectId(
  value: string | undefined,
  fieldName: string,
): ObjectId | Response {
  if (value === undefined || value === null || typeof value !== "string") {
    return errorResponse(`Missing ${fieldName}`, `MISSING_${fieldName.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`, 400);
  }
  const trimmed = value.trim();
  if (!trimmed || !ObjectId.isValid(trimmed)) {
    return errorResponse(`Invalid ${fieldName}`, `INVALID_${fieldName.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`, 400);
  }
  return new ObjectId(trimmed);
}
