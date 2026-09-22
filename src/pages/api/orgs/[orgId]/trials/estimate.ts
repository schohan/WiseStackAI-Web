import type { APIContext } from "astro";
import {
  jsonResponse,
  trialErrorResponse,
  trialService,
  withTrialAuth,
} from "../../../../../../lib/modules/model-trials/trial-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withTrialAuth(context, "trial.read");
  if (auth instanceof Response) return auth;

  const categoryId = context.url.searchParams.get("category")?.trim() ?? "";
  if (!categoryId) {
    return jsonResponse(
      { error: "Query parameter category is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const providers = [
    ...context.url.searchParams.getAll("provider"),
    ...(context.url.searchParams.get("providers")?.split(",") ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const topNRaw = context.url.searchParams.get("topN");
  const topN = topNRaw ? Number(topNRaw) : undefined;

  try {
    const service = trialService(auth.db, auth.orgId);
    const estimate = await service.estimateForCategory({
      categoryId,
      providerSlugs: providers.length ? providers : undefined,
      topN: topN && Number.isFinite(topN) ? topN : undefined,
    });
    return jsonResponse(estimate);
  } catch (err) {
    return trialErrorResponse(err);
  }
}
