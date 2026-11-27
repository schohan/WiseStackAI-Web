import type { Db } from "mongodb";
import type { ObjectId } from "mongodb";
import {
	canCreateDataset,
	canDeleteDataset,
	canEditDataset,
	canRunEvaluations,
	canRunModelMatcher,
	canReadModelMatcher,
	type PermissionContext,
} from "./permissions";

export interface WorkspacePageTeam {
	_id: string;
	name: string;
}

export interface WorkspaceLibraryPageProps {
	canRunEvaluations: boolean;
	canCreateDataset: boolean;
	canEditDataset: boolean;
	canDeleteDataset: boolean;
	canReadModelMatcher: boolean;
	canRunModelMatcher: boolean;
	teams: WorkspacePageTeam[];
}

export async function loadWorkspaceLibraryPageProps(
	db: Db,
	organizationId: ObjectId,
	permissionCtx: PermissionContext,
): Promise<WorkspaceLibraryPageProps> {
	const teams = await db
		.collection("teams")
		.find({ organizationId })
		.project({ _id: 1, name: 1 })
		.toArray();

	return {
		canRunEvaluations: canRunEvaluations(permissionCtx),
		canCreateDataset: canCreateDataset(permissionCtx),
		canEditDataset: canEditDataset(permissionCtx),
		canDeleteDataset: canDeleteDataset(permissionCtx),
		canReadModelMatcher: canReadModelMatcher(permissionCtx),
		canRunModelMatcher: canRunModelMatcher(permissionCtx),
		teams: teams.map((t) => ({
			_id: t._id.toString(),
			name: t.name as string,
		})),
	};
}
