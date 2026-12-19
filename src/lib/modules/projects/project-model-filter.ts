import { ObjectId, type Db } from "mongodb";
import { InferenceRegistryService } from "../../features/model-registry/workflows/catalog/inference-registry.service";
import { complianceGaps, complianceProfiles, hasComplianceRequirements, type ComplianceOptions } from "../../find/model-filter";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { QUICK_COMPARES_COLLECTION, type QuickCompareDocument } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema";
import { ProjectRepository } from "./project.repository";

/** A run asked for models that miss the project's compliance requirements (model filter layer 2). */
export class ModelsOutsideProjectRequirementsError extends Error {
  constructor(public readonly models: Array<{ name: string; gaps: string[] }>) {
    super(
      `${models.map((model) => `${model.name} (${model.gaps.join(", ")})`).join("; ")} ${
        models.length === 1 ? "doesn't" : "don't"
      } meet this project's compliance requirements. Remove ${models.length === 1 ? "it" : "them"} and try again.`,
    );
    this.name = "ModelsOutsideProjectRequirementsError";
  }
}

/** Matches the picker's cap: the registry holds every row in memory, so one page is the full active set. */
const ACTIVE_ROW_LIMIT = 15_000;

/**
 * Server check for filter layer 2. Uses the same registry rows and the same rule as the pickers,
 * so a model the picker offered is never refused here. A model with no compliance facts fails
 * any requirement. Does nothing when the project asks for nothing.
 */
export async function assertModelsMeetProjectCompliance(
  db: Db,
  orgId: ObjectId,
  projectId: ObjectId | string | null | undefined,
  models: { by: "inferenceId" | "catalogModelId"; ids: string[] },
): Promise<void> {
  if (!projectId || models.ids.length === 0) return;
  const project = await new ProjectRepository(db, orgId).findById(
    typeof projectId === "string" ? new ObjectId(projectId) : projectId,
  );
  const required = project?.requirements?.compliance;
  if (!hasComplianceRequirements(required)) return;

  const { models: rows } = await new InferenceRegistryService(db).browseInferenceRegistry({
    status: "active",
    limit: ACTIVE_ROW_LIMIT,
  });
  const byId = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = models.by === "inferenceId" ? row.inferenceId : row.catalogModelId;
    if (key && !byId.has(key)) byId.set(key, row);
  }

  const failing = models.ids.flatMap((id) => {
    const row = byId.get(id);
    const gaps = complianceGaps(row?.compliance, required);
    return gaps.length ? [{ name: row?.name ?? id, gaps }] : [];
  });
  if (failing.length > 0) throw new ModelsOutsideProjectRequirementsError(failing);
}

/** What the Compliance settings need to show a requirement's effect before it is saved. */
export async function complianceOptions(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<ComplianceOptions> {
  const [{ models: rows }, choices, approvals] = await Promise.all([
    new InferenceRegistryService(db).browseInferenceRegistry({ status: "active", limit: ACTIVE_ROW_LIMIT }),
    db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
      .find(
        { organizationId: orgId, projectId, winnerInferenceId: { $exists: true }, "choice.name": { $exists: true }, archivedAt: { $exists: false } },
        { projection: { winnerInferenceId: 1, "choice.name": 1 } },
      )
      .limit(200)
      .toArray(),
    db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find(
        {
          organizationId: orgId, projectId, kind: { $ne: "run" }, status: { $ne: "archived" },
          approvedModel: { $exists: true }, "approvedModel.supersededAt": { $exists: false },
        },
        { projection: { name: 1, "approvedModel.modelId": 1 } },
      )
      .limit(200)
      .toArray(),
  ]);
  const inUse = (id: string, name: string, kind: "chosen" | "approved") => {
    const row = rows.find((entry) => (kind === "chosen" ? entry.inferenceId : entry.catalogModelId) === id);
    return { name, kind, model: row?.name ?? "Model name unavailable", facts: row?.compliance ?? {} };
  };
  return {
    profiles: complianceProfiles(rows.map((row) => row.compliance)),
    regions: [...new Set(rows.flatMap((row) => row.compliance?.dataResidency ?? []))].sort(),
    inUse: [
      ...choices.map((trial) => inUse(trial.winnerInferenceId!, trial.choice!.name, "chosen")),
      ...approvals.map((record) => inUse(record.approvedModel!.modelId, record.name, "approved")),
    ],
  };
}
