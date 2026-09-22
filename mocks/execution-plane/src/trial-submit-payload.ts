import { parseTrialRunRequest } from "@contracts";

export function parseTrialSubmitPayload(body: unknown) {
  return parseTrialRunRequest(body);
}
