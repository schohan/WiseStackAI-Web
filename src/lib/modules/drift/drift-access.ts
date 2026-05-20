import type { Db, ObjectId } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../billing/billing.schema";
import {
	DEFAULT_FEATURE_FLAGS,
	ORGANIZATIONS_COLLECTION,
	type OrganizationPlan,
} from "../organization/organization.schema";

export interface DriftAccessStatus {
	featureEnabled: boolean;
	billingEnabled: boolean;
	canConfigureWatch: boolean;
	plan: OrganizationPlan;
}

export async function getDriftAccess(
	db: Db,
	orgId: ObjectId,
): Promise<DriftAccessStatus> {
	const org = await db
		.collection<{ plan: OrganizationPlan; featureFlags?: Record<string, boolean> }>(
			ORGANIZATIONS_COLLECTION,
		)
		.findOne({ _id: orgId });

	const plan = org?.plan ?? "free";
	const planDefaults = DEFAULT_FEATURE_FLAGS[plan] ?? DEFAULT_FEATURE_FLAGS.free;
	const featureEnabled =
		org?.featureFlags?.enableDriftMonitoring ??
		planDefaults.enableDriftMonitoring ??
		false;

	const billing = await db
		.collection<{
			driftTrackingEnabled?: boolean;
			driftAddOnCancelAtPeriodEnd?: boolean;
		}>(BILLING_ACCOUNTS_COLLECTION)
		.findOne({ organizationId: orgId });

	const billingEnabled = Boolean(
		billing?.driftTrackingEnabled && !billing?.driftAddOnCancelAtPeriodEnd,
	);

	return {
		featureEnabled,
		billingEnabled,
		canConfigureWatch: featureEnabled && billingEnabled,
		plan,
	};
}
