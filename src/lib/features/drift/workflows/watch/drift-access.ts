import type { Db, ObjectId } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../billing/workflows/accounts/billing.schema";
import { estimateDriftMonitorCredits } from "../../../billing/workflows/accounts/credit-costs";
import { isDriftEnabledForPlan } from "../../../billing/workflows/accounts/plan-config";
import {
	ORGANIZATIONS_COLLECTION,
	normalizeOrganizationPlan,
	type OrganizationPlan,
} from "../../../../modules/organization/organization.schema";

/** Credits required to start monitoring (one interaction, rounded up). */
export const DRIFT_MONITOR_MIN_CREDITS = estimateDriftMonitorCredits(1);

export interface DriftAccessStatus {
	/** True on every plan except Free. */
	featureEnabled: boolean;
	/** True when the plan includes drift. Legacy add-on flag is not required. */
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
	// Plan is the source of truth. A stored enableDriftMonitoring: false from
	// org creation must not keep paid plans on the old Platform-only gate.
	const featureEnabled = isDriftEnabledForPlan(plan);

	const billing = await db
		.collection<{ driftTrackingEnabled?: boolean; creditBalance?: number }>(
			BILLING_ACCOUNTS_COLLECTION,
		)
		.findOne({ organizationId: orgId });

	const creditBalance = billing?.creditBalance ?? 0;
	const creditsSufficient = creditBalance >= DRIFT_MONITOR_MIN_CREDITS;
	const billingEnabled = featureEnabled || Boolean(billing?.driftTrackingEnabled);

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
