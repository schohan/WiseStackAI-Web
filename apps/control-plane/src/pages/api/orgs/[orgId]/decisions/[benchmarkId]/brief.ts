import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import {
  buildDecisionBrief,
  decisionBriefToMarkdown,
} from "../../../../../../lib/features/benchmarks/workflows/runs/decision-brief";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** A decision brief built from stored records. `?format=md` (default) or `json`. Needs benchmark.export; logged. */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permission = await requirePermission(db, session.user.id, orgId, "benchmark.export");
  if (permission instanceof Response) return permission;

  const { benchmarkId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
    return json({ error: "Invalid decision ID", code: "VALIDATION_ERROR" }, 400);
  }
  const format = url.searchParams.get("format") ?? "md";
  if (format !== "md" && format !== "json") {
    return json({ error: 'format must be "md" or "json"', code: "VALIDATION_ERROR" }, 400);
  }

  const brief = await buildDecisionBrief(db, orgId, new ObjectId(benchmarkId));
  if (!brief) return json({ error: "Decision not found", code: "NOT_FOUND" }, 404);

  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: new ObjectId(session.user.id), type: "user" },
      action: "decision.brief_export",
      resourceType: "benchmark",
      resourceId: new ObjectId(benchmarkId),
      after: { format, status: brief.decision.status },
      headers: request.headers,
    }),
  );

  const slug = (brief.decision.workspace ?? brief.decision.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "decision";
  const filename = `decision-brief-${slug}-${brief.generatedAt.slice(0, 10)}.${format}`;
  return new Response(format === "md" ? decisionBriefToMarkdown(brief) : JSON.stringify(brief, null, 2), {
    status: 200,
    headers: {
      "Content-Type": format === "md" ? "text/markdown; charset=utf-8" : "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
