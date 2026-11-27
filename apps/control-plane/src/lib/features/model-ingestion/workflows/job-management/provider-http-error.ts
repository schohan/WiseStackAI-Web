const GENERIC_AUTH_DETAILS = [
  "missing authentication header",
  "missing authentication",
  "user not found",
  "unauthorized",
  "invalid api key",
  "invalid_api_key",
  "incorrect api key",
  "invalid token",
  "invalid bearer token",
  "authentication required",
  "not authenticated",
];

/** Pull a short provider sentence out of a JSON or plain-text error body. */
export function providerErrorDetail(body: string): string | undefined {
  const trimmed = body.trim();
  if (!trimmed) return undefined;

  let message = trimmed;
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    };
    if (typeof parsed.error === "string") message = parsed.error;
    else if (
      parsed.error &&
      typeof parsed.error === "object" &&
      typeof parsed.error.message === "string"
    ) {
      message = parsed.error.message;
    } else if (typeof parsed.message === "string") message = parsed.message;
  } catch {
    message = trimmed;
  }

  const clean = message.replace(/\s+/g, " ").trim();
  if (!clean || clean.startsWith("{") || clean.startsWith("[")) return undefined;
  return clean.slice(0, 180);
}

function isGenericAuthDetail(detail: string): boolean {
  const normalized = detail.toLowerCase().replace(/[.\s]+$/g, "").trim();
  return GENERIC_AUTH_DETAILS.some(
    (item) => normalized === item || normalized.includes(item),
  );
}

/**
 * User-facing failure for a provider HTTP call.
 * 401/403 means the key stored on the provider source was rejected, even when
 * the provider text says "Missing Authentication header" or "User not found".
 */
export function providerRequestFailureMessage(input: {
  status: number;
  body?: string;
  /** Gerund phrase, e.g. "verifying the API key" or "listing models". */
  during: string;
  url?: string;
}): string {
  const detail = input.body ? providerErrorDetail(input.body) : undefined;
  const where = input.url ? ` (${input.url})` : "";

  if (input.status === 401 || input.status === 403) {
    let message =
      `Authentication failed (${input.status}) due to a bad API key. ` +
      `The key stored on this provider source was rejected while ${input.during}${where}. ` +
      "Update the API key and refresh again.";
    if (detail && !isGenericAuthDetail(detail)) {
      message += ` Provider said: ${detail}.`;
    }
    return message;
  }

  const what = input.during.charAt(0).toUpperCase() + input.during.slice(1);
  if (detail) return `${what} failed (${input.status})${where}. ${detail}`;
  return `${what} failed (${input.status})${where}.`;
}
