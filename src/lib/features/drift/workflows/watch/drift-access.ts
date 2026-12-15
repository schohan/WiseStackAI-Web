import type { Db, ObjectId } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../billing/workflows/accounts/billing.schema";
import { estimateDriftMonitorCredits } from "../../../billing/workflows/accounts/credit-costs";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";
import {
	ORGANIZATIONS_COLLECTION,
	normalizeOrganizationPlan,
	type OrganizationPlan,
} from "../../../../modules/organization/organization.schema";

/** Credits required to start monitoring (one interaction, rounded up). */
export const DRIFT_MONITOR_MIN_CREDITS = estimateDriftMonitorCredits(1);

export interface DriftAccessStatus {
	/** True when the enableDriftMonitoring release flag is on for this org. */
	featureEnabled: boolean;
	/** Matches featureEnabled. Credit balance is checked separately. */
	billingEnabled: boolean;
	creditBalance: number;
	creditsSufficient: boolean;
	canConfigureWatch: boolean;
	plan: OrganizationPlan;
	canViewBilling: boolean;
	canManageBilling: boolean;
}

export async function getDriftAccess(
	db: Db,
	orgId: ObjectId,
	options?: { permissionKeys?: readonly string[] },
): Promise<DriftAccessStatus> {
	const org = await db
		.collection<{ plan: OrganizationPlan }>(ORGANIZATIONS_COLLECTION)
		.findOne({ _id: orgId });

	const plan = normalizeOrganizationPlan(org?.plan ?? "free");
	const featureEnabled = await new SystemConfigService(db).isFeatureEnabled(
		orgId,
		"enableDriftMonitoring",
	);

	const billing = await db
		.collection<{ creditBalance?: number }>(BILLING_ACCOUNTS_COLLECTION)
		.findOne({ organizationId: orgId });

	const creditBalance = billing?.creditBalance ?? 0;
	const creditsSufficient = creditBalance >= DRIFT_MONITOR_MIN_CREDITS;
	const billingEnabled = featureEnabled;

	const permissionKeys = new Set(options?.permissionKeys ?? []);
	const canViewBilling =
		permissionKeys.has("billing.view") || permissionKeys.has("billing.manage");
	const canManageBilling = permissionKeys.has("billing.manage");

	return {
		featureEnabled,
		billingEnabled,
		creditBalance,
		creditsSufficient,
		canConfigureWatch: featureEnabled && creditsSufficient,
		plan,
		canViewBilling,
		canManageBilling,
	};
}
