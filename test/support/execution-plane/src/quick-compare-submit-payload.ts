import { parseQuickCompareRunRequest } from "@contracts";

export function parseQuickCompareSubmitPayload(body: unknown) {
  return parseQuickCompareRunRequest(body);
}
