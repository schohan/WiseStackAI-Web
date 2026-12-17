import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";

export const prerender = false;

/** Most projects one request may ask about; the Projects page sends one team's list. */
const MAX_PROJECT_IDS = 200;

/**
 * GET ?projectIds=a,b,c → { summaries: { [projectId]: { total, completed, lastUpdatedAt } } }.
 * Counts non-archived Quick Compares for the Projects page cards. Projects with none are left out.
 */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;

  const raw = (context.url.searchParams.get("projectIds") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (raw.length > MAX_PROJECT_IDS) {
    return jsonResponse(
      { error: `Ask about at most ${MAX_PROJECT_IDS} projects at a time.`, code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (raw.some((id) => !ObjectId.isValid(id))) {
    return jsonResponse({ error: "Invalid projectIds", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const summaries = await service.summarizeByProjects(raw.map((id) => new ObjectId(id)));
    return jsonResponse({ summaries });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
