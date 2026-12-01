import { livenessResponse } from "../../lib/health/health";

export const prerender = false;

/** Liveness probe. Public; answers even when MongoDB is down. */
export function GET(): Response {
  return livenessResponse();
}
