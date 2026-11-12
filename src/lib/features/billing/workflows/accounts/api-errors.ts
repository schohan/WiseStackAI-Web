export interface BillingApiErrorBody {
	error?: string;
	code?: string;
}

export function formatBillingApiError(
	data: BillingApiErrorBody,
	fallback: string,
): string {
	switch (data.code) {
		case "INSUFFICIENT_PERMISSION":
			return "You do not have permission to view billing for this organization. Ask your org admin to review plan settings or enable add-ons.";
		case "NO_MEMBERSHIP":
			return "You are not a member of this organization.";
		case "UPGRADE_REQUIRED":
			return (
				data.error ??
				"This action requires a paid plan. Upgrade to Team or Platform first."
			);
		case "NO_SUBSCRIPTION":
			return (
				data.error ??
				"No active subscription. Subscribe to a plan before enabling add-ons."
			);
		case "ALREADY_ENABLED":
			return data.error ?? "This add-on is already enabled.";
		case "STRIPE_NOT_CONFIGURED":
			return "Billing is not configured for this environment. Contact your administrator.";
		case "ADDON_NOT_AVAILABLE":
			return "This add-on is not available right now.";
		case "BILLING_NOT_FOUND":
			return data.error ?? "Billing account not found for this organization.";
		default:
			if (data.error === "Forbidden") {
				return "You do not have permission to manage billing. Ask your org admin for help.";
			}
			return data.error ?? fallback;
	}
}
