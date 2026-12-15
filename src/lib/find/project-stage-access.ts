/** Server-side access for project stage pages. A stage the viewer cannot use stays visible, locked. */
import type { Db, ObjectId } from "mongodb";
import { quickCompareOpenForViewer } from "../features/quick-compare/workflows/quick-compare/quick-compare-access";
import { isBenchmarksEnabled } from "../features/benchmarks/workflows/runs/benchmark-access";
import { SystemConfigService } from "../modules/system-config/system-config.service";
import {
	canReadQuickCompare,
	canRunBenchmarks,
	canRunQuickCompare,
	hasPermission,
	type PermissionContext,
} from "../permissions";

export interface ProjectStageAccess {
	showQuickCompare: boolean;
	showBenchmarks: boolean;
	canRunQuickCompare: boolean;
	canRunBenchmarks: boolean;
	canReadPrompts: boolean;
	canCreatePrompts: boolean;
	/** Pinning changes the project, so it needs project.update as well as prompt.read. */
	canPinPrompt: boolean;
}

export async function getProjectStageAccess(
	db: Db,
	organizationId: ObjectId,
	permCtx: PermissionContext,
): Promise<ProjectStageAccess> {
	const flags = new SystemConfigService(db);
	const quickCompareOn = quickCompareOpenForViewer(
		await flags.isFeatureEnabled(organizationId, "enableQuickCompare"),
	);
	const benchmarksOn = await isBenchmarksEnabled(db, organizationId);
	const showQuickCompare = quickCompareOn && canReadQuickCompare(permCtx);
	const showBenchmarks = benchmarksOn && hasPermission(permCtx, "benchmark.read");
	return {
		showQuickCompare,
		showBenchmarks,
		canRunQuickCompare: showQuickCompare && canRunQuickCompare(permCtx),
		canRunBenchmarks: showBenchmarks && canRunBenchmarks(permCtx),
		canReadPrompts: hasPermission(permCtx, "prompt.read"),
		canCreatePrompts: hasPermission(permCtx, "prompt.create"),
		canPinPrompt: hasPermission(permCtx, "prompt.read") && hasPermission(permCtx, "project.update"),
	};
}
