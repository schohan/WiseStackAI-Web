import { ObjectId, type Db } from "mongodb";
import { InferenceRegistryService } from "../../features/model-registry/workflows/catalog/inference-registry.service";
import { complianceGaps, hasComplianceRequirements } from "../../find/model-filter";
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
