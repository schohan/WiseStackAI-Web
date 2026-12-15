import { type Db, ObjectId } from "mongodb";
import { findAccessibleProject } from "../../../../modules/projects/project-access";
import { GOLDEN_SYNTHESIS_JOBS_COLLECTION } from "../../../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GOLDEN_DATASETS_COLLECTION, type GoldenDatasetDocument } from "./golden-dataset.schema";

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Null when this user may use the dataset; otherwise the 400/404 response to return.
 * A dataset follows its project's access, so another project's members get a 404.
 */
export async function requireDatasetAccess(
  db: Db,
  orgId: ObjectId,
  userId: string,
  datasetId: unknown,
): Promise<Response | null> {
  if (typeof datasetId !== "string" || !ObjectId.isValid(datasetId)) {
    return json({ error: "Invalid dataset ID", code: "INVALID_DATASET_ID" }, 400);
  }
  const dataset = await db
    .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
    .findOne({ _id: new ObjectId(datasetId), organizationId: orgId }, { projection: { projectId: 1 } });
  const project = dataset?.projectId
    ? await findAccessibleProject(db, orgId, new ObjectId(userId), dataset.projectId)
    : null;
  if (!project) return json({ error: "Dataset not found", code: "DATASET_NOT_FOUND" }, 404);
  return null;
}

/** Same rule for a synthesis job: it follows the project it was started in. */
export async function requireSynthesisJobAccess(
  db: Db,
  orgId: ObjectId,
  userId: string,
  jobId: unknown,
): Promise<Response | null> {
  if (typeof jobId !== "string" || !ObjectId.isValid(jobId)) {
    return json({ error: "Invalid job id", code: "VALIDATION_ERROR" }, 400);
  }
  const job = await db
    .collection<{ projectId?: ObjectId; organizationId: ObjectId }>(GOLDEN_SYNTHESIS_JOBS_COLLECTION)
    .findOne({ _id: new ObjectId(jobId), organizationId: orgId }, { projection: { projectId: 1 } });
  const project = job?.projectId
    ? await findAccessibleProject(db, orgId, new ObjectId(userId), job.projectId)
    : null;
  if (!project) return json({ error: "Synthesis job not found", code: "NOT_FOUND" }, 404);
  return null;
}
