import type { Db } from "mongodb";
import type { ObjectId } from "mongodb";

export interface WorkspacePageTeam {
	_id: string;
	name: string;
}

export interface WorkspaceLibraryPageProps {
	canRunEvaluations: boolean;
	canCreateDataset: boolean;
	canEditDataset: boolean;
	canDeleteDataset: boolean;
	teams: WorkspacePageTeam[];
}

export async function loadWorkspaceLibraryPageProps(
	db: Db,
	roleId: ObjectId,
	organizationId: ObjectId,
): Promise<WorkspaceLibraryPageProps> {
	const role = await db.collection("roles").findOne({ _id: roleId });
	const canRunEvaluations =
		role?.name === "org_admin" || role?.name === "team_admin" || role?.name === "team_member";
	const canEdit = role?.name === "org_admin" || role?.name === "team_admin";

	const teams = await db
		.collection("teams")
		.find({ organizationId })
		.project({ _id: 1, name: 1 })
		.toArray();

	return {
		canRunEvaluations,
		canCreateDataset: canRunEvaluations,
		canEditDataset: canEdit,
		canDeleteDataset: canEdit,
		teams: teams.map((t) => ({
			_id: t._id.toString(),
			name: t.name as string,
		})),
	};
}
