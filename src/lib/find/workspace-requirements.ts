/** Format preset requirements as display chips for workspace headers. */

export interface WorkspaceRequirementChip {
	key: string;
	label: string;
	className?: string;
}

export interface WorkspaceRequirementsInput {
	taskType?: string;
	maxLatency?: { p50?: number; p95?: number };
	maxBudget?: { monthlyUsd?: number; perRequestUsd?: number };
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
	minContextWindow?: number;
}

export function formatTaskTypeLabel(taskType: string): string {
	return taskType
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

export function requirementChipsFrom(
	requirements: WorkspaceRequirementsInput | undefined,
): WorkspaceRequirementChip[] {
	if (!requirements) return [];
	const chips: WorkspaceRequirementChip[] = [];

	if (requirements.taskType) {
		chips.push({
			key: "taskType",
			label: formatTaskTypeLabel(requirements.taskType),
			className: "badge--info",
		});
	}
	if (requirements.compliance?.hipaa) {
		chips.push({ key: "hipaa", label: "HIPAA" });
	}
	if (requirements.compliance?.gdpr) {
		chips.push({ key: "gdpr", label: "GDPR" });
	}
	if (requirements.compliance?.soc2) {
		chips.push({ key: "soc2", label: "SOC 2" });
	}
	if (requirements.maxLatency?.p95 != null) {
		chips.push({
			key: "latency",
			label: `p95 ≤ ${requirements.maxLatency.p95}ms`,
		});
	}
	if (requirements.maxBudget?.monthlyUsd != null) {
		chips.push({
			key: "budget",
			label: `≤ $${requirements.maxBudget.monthlyUsd}/mo`,
		});
	}
	if (requirements.minContextWindow) {
		chips.push({
			key: "context",
			label: `${(requirements.minContextWindow / 1000).toFixed(0)}K context`,
		});
	}

	return chips;
}
