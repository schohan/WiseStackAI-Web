import { parseGoldenSynthesisRequest } from "@contracts";

export function parseSynthesisSubmitPayload(body: unknown) {
  return parseGoldenSynthesisRequest(body);
}
