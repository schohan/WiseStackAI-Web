/** Server-side check for project pages: a missing project and one hidden from this viewer look the same. */
import { ObjectId, type Db } from "mongodb";
import { findAccessibleProject } from "../modules/projects/project-access";

/** What every project tab shows above its tabs. Read on the server so the heading never changes after load. */
export interface ProjectHeading {
	name: string;
	description?: string;
}

/** The project's heading, or null when this viewer can't open the project. */
export async function loadProjectHeading(
	db: Db,
	organizationId: ObjectId,
	userId: string,
	projectId: string,
): Promise<ProjectHeading | null> {
	if (!ObjectId.isValid(projectId) || !ObjectId.isValid(userId)) return null;
	const project = await findAccessibleProject(db, organizationId, new ObjectId(userId), new ObjectId(projectId));
	return project && { name: project.name, description: project.description };
}

export async function canOpenProjectPage(
	db: Db,
	organizationId: ObjectId,
	userId: string,
	projectId: string,
): Promise<boolean> {
	return (await loadProjectHeading(db, organizationId, userId, projectId)) !== null;
}
