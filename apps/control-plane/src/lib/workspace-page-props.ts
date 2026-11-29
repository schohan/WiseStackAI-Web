import type { Db } from "mongodb";
import type { ObjectId } from "mongodb";
import {
	canCreateDataset,
	canDeleteDataset,
	canEditDataset,
	canRunBenchmarks,
	canRunQuickCompare,
	canReadQuickCompare,
	type PermissionContext,
} from "./permissions";

export interface WorkspacePageTeam {
	_id: string;
	name: string;
}

export interface WorkspaceLibraryPageProps {
	canRunBenchmarks: boolean;
	canCreateDataset: boolean;
	canEditDataset: boolean;
	canDeleteDataset: boolean;
	canReadQuickCompare: boolean;
	canRunQuickCompare: boolean;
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
		canRunBenchmarks: canRunBenchmarks(permissionCtx),
		canCreateDataset: canCreateDataset(permissionCtx),
		canEditDataset: canEditDataset(permissionCtx),
		canDeleteDataset: canDeleteDataset(permissionCtx),
		canReadQuickCompare: canReadQuickCompare(permissionCtx),
		canRunQuickCompare: canRunQuickCompare(permissionCtx),
		teams: teams.map((t) => ({
			_id: t._id.toString(),
			name: t.name as string,
		})),
	};
}
