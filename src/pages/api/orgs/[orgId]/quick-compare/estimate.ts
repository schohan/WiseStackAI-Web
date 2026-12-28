import { ObjectId } from "mongodb";
import type { APIContext } from "astro";
import {
  jsonResponse,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;

  const projectId = context.url.searchParams.get("projectId") ?? "";
  const spender = {
    userId: new ObjectId(auth.session.user.id),
    projectId: ObjectId.isValid(projectId) ? new ObjectId(projectId) : null,
  };

  const countRaw = context.url.searchParams.get("count");
  if (countRaw !== null) {
    const modelCount = Number(countRaw);
    if (!Number.isInteger(modelCount)) {
      return jsonResponse(
        { error: "Query parameter count must be an integer", code: "VALIDATION_ERROR" },
        400,
      );
    }
    try {
      const service = trialService(auth.db, auth.orgId, auth);
      const estimate = await service.estimateForCount(modelCount, spender);
      return jsonResponse(estimate);
    } catch (err) {
      return trialErrorResponse(err);
    }
  }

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
    const service = trialService(auth.db, auth.orgId, auth);
    const estimate = await service.estimateForCategory({
      categoryId,
      providerSlugs: providers.length ? providers : undefined,
      topN: topN && Number.isFinite(topN) ? topN : undefined,
    }, spender);
    return jsonResponse(estimate);
  } catch (err) {
    return trialErrorResponse(err);
  }
}
