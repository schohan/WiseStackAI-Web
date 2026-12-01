import { ensureMongoConnected, getMongoDb } from "../../lib/db-config";
import { readinessResponse } from "../../lib/health/health";

export const prerender = false;

/** Readiness probe. Public; 503 until MongoDB answers a ping. */
export async function GET(): Promise<Response> {
  return readinessResponse(async () => {
    await ensureMongoConnected();
    await getMongoDb().command({ ping: 1 });
  });
}
