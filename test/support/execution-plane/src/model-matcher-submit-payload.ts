import { parseModelMatcherRunRequest } from "@contracts";

export function parseModelMatcherSubmitPayload(body: unknown) {
  return parseModelMatcherRunRequest(body);
}
