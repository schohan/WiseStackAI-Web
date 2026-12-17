import { type Db, ObjectId } from "mongodb";
import { findAccessibleProject } from "../../../../modules/projects/project-access";
import { QUICK_COMPARES_COLLECTION } from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import {
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
  type DatasetSourceDocument,
} from "../../../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import {
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  GOLDEN_DATASETS_COLLECTION,
} from "../datasets/golden-dataset.schema";

/**
 * Whether this user may see a case file. A file follows the projects that use it, like
 * datasets do: the uploader can always see it; anyone else needs access to a project whose
 * dataset case, Quick Compare or image synthesis job refers to it. So a file used only in a
 * private (or superadmin-owned) project stays hidden from other members.
 */
export async function canReadCaseFile(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  file: Pick<DatasetSourceDocument, "_id" | "createdBy">,
): Promise<boolean> {
  if (file.createdBy?.equals(userId)) return true;
  for (const projectId of await projectsUsingFile(db, orgId, file._id)) {
    if (await findAccessibleProject(db, orgId, userId, projectId)) return true;
  }
  return false;
}

async function projectsUsingFile(db: Db, orgId: ObjectId, fileId: ObjectId): Promise<ObjectId[]> {
  const id = fileId.toString();
  const datasetIds = await db
    .collection<{ datasetId: ObjectId }>(GOLDEN_DATASET_VERSIONS_COLLECTION)
    .distinct("datasetId", { organizationId: orgId, "samples.files.fileId": id });
  const [datasetProjects, compareProjects, jobProjects] = await Promise.all([
    datasetIds.length === 0
      ? []
      : db
          .collection<{ projectId?: ObjectId }>(GOLDEN_DATASETS_COLLECTION)
          .distinct("projectId", { organizationId: orgId, _id: { $in: datasetIds } }),
    db
      .collection<{ projectId: ObjectId }>(QUICK_COMPARES_COLLECTION)
      .distinct("projectId", {
        organizationId: orgId,
        $or: [{ "attachments.fileId": id }, { "runs.attachments.fileId": id }],
      }),
    db
      .collection<{ projectId?: ObjectId }>(GOLDEN_SYNTHESIS_JOBS_COLLECTION)
      .distinct("projectId", { organizationId: orgId, documentIds: fileId }),
  ]);
  const unique = new Map<string, ObjectId>();
  for (const projectId of [...datasetProjects, ...compareProjects, ...jobProjects]) {
    if (projectId instanceof ObjectId) unique.set(projectId.toString(), projectId);
  }
  return [...unique.values()];
}
