/** Server-side check for project pages: a missing project and one hidden from this viewer look the same. */
import { ObjectId, type Db } from "mongodb";
import { findAccessibleProject } from "../modules/projects/project-access";

export async function canOpenProjectPage(
	db: Db,
	organizationId: ObjectId,
	userId: string,
	projectId: string,
): Promise<boolean> {
	if (!ObjectId.isValid(projectId) || !ObjectId.isValid(userId)) return false;
	const project = await findAccessibleProject(db, organizationId, new ObjectId(userId), new ObjectId(projectId));
	return project !== null;
}
