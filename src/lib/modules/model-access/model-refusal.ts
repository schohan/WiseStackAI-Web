import { ModelsOutsideOrgAccessError } from "./model-access";

/** A run refused because the org's model access lists rule out its models. Every route that starts runs answers this with a 400. */
export function modelRefusal(err: unknown): { error: string; code: string } | null {
  if (err instanceof ModelsOutsideOrgAccessError) return { error: err.message, code: "MODELS_OUTSIDE_ORG_ACCESS" };
  return null;
}
