import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";

export class FinOpsFeatureDisabledError extends Error {
	constructor(feature: "planning" | "guardrails") {
		super(`${feature === "planning" ? "FinOps planning" : "Cost guardrails"} are not enabled`);
		this.name = "FinOpsFeatureDisabledError";
	}
}

export async function requireFinOpsPlanning(db: Db, orgId: ObjectId): Promise<void> {
	if (!(await finOpsPlanningEnabled(db, orgId))) {
		throw new FinOpsFeatureDisabledError("planning");
	}
}

export async function finOpsPlanningEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
	try {
		return await new SystemConfigService(db).isFeatureEnabled(orgId, "enableTcoDashboard");
	} catch {
		return false;
	}
}

export async function costGuardrailsEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
	try {
		return await new SystemConfigService(db).isFeatureEnabled(orgId, "enableCostGuardrails");
	} catch {
		return false;
	}
}

export async function requireCostGuardrails(db: Db, orgId: ObjectId): Promise<void> {
	if (!(await costGuardrailsEnabled(db, orgId))) {
		throw new FinOpsFeatureDisabledError("guardrails");
	}
}
