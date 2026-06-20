import type { Db, ObjectId } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../billing/billing.schema";
import {
	DEFAULT_FEATURE_FLAGS,
	ORGANIZATIONS_COLLECTION,
	normalizeOrganizationPlan,
	type OrganizationPlan,
} from "../organization/organization.schema";
import { isDriftEnabledForPlan } from "../billing/plan-config";

export interface DriftAccessStatus {
	featureEnabled: boolean;
	billingEnabled: boolean;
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
		.collection<{ plan: OrganizationPlan; featureFlags?: Record<string, boolean> }>(
			ORGANIZATIONS_COLLECTION,
		)
		.findOne({ _id: orgId });

	const plan = normalizeOrganizationPlan(org?.plan ?? "free");
	const planDefaults = DEFAULT_FEATURE_FLAGS[plan] ?? DEFAULT_FEATURE_FLAGS.free;
	const featureEnabled =
		org?.featureFlags?.enableDriftMonitoring ??
		planDefaults.enableDriftMonitoring ??
		false;

	// Drift is included on Growth+ plans and metered via credits (no separate Stripe add-on).
	const billing = await db
		.collection<{ driftTrackingEnabled?: boolean }>(BILLING_ACCOUNTS_COLLECTION)
		.findOne({ organizationId: orgId });

	const planDriftEnabled = isDriftEnabledForPlan(plan);
	const billingEnabled = planDriftEnabled || Boolean(billing?.driftTrackingEnabled);

	const permissionKeys = new Set(options?.permissionKeys ?? []);
	const canViewBilling =
		permissionKeys.has("billing.view") || permissionKeys.has("billing.manage");
	const canManageBilling = permissionKeys.has("billing.manage");

	return {
		featureEnabled,
		billingEnabled,
		canConfigureWatch: featureEnabled && billingEnabled,
		plan,
		canViewBilling,
		canManageBilling,
	};
}
