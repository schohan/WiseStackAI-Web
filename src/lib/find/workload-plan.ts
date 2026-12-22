import type { MeasuredTokens } from "../features/finops/workflows/portfolio/measured-tokens";
import type { WorkloadScenario, WorkloadScenarios } from "../features/finops/workflows/portfolio/cost-projection.schema";
import { requestsPerMonth, workloadSources, type WorkloadSources } from "./workload-defaults";

/** What `GET finops/workload-profiles?projectId=` sends, as the browser reads it. */
export interface WorkloadPlan {
	profile: {
		scope: "organization" | "team" | "project";
		name: string;
		scenarios: WorkloadScenarios;
		sources?: WorkloadSources;
		assumptions?: string[];
	} | null;
	measuredTokens: MeasuredTokens | null;
	canEdit: boolean;
}

/** Null when planning is off for the organization, or the plan can't be read: nothing to ask for then. */
export async function fetchWorkloadPlan(orgId: string, projectId: string): Promise<WorkloadPlan | null> {
	try {
		const response = await fetch(`/api/orgs/${orgId}/finops/workload-profiles?${new URLSearchParams({ projectId })}`);
		return response.ok ? ((await response.json()) as WorkloadPlan) : null;
	} catch {
		return null;
	}
}

/**
 * True when nobody has said how many requests to expect. Token counts still on their starting
 * numbers don't count: they shift the cost, but the volume is what no one else can guess.
 */
export function needsEstimate(plan: Pick<WorkloadPlan, "profile">): boolean {
	if (!plan.profile) return true;
	const { base } = plan.profile.scenarios;
	return workloadSources({ ...base, requestsPerMonth: requestsPerMonth(base) }, plan.profile.sources).requests === "default";
}

export interface EstimateAnswer {
	requests: number;
	inputTokens: number;
	outputTokens: number;
	sources: WorkloadSources;
}

/** The save request for an answered prompt. It keeps the plan's name, notes and any range the new volume still fits. */
export function estimateRequest(projectId: string, plan: Pick<WorkloadPlan, "profile">, answer: EstimateAnswer) {
	const at = (requestsPerPeriod: number): WorkloadScenario => ({
		requestsPerPeriod,
		requestPeriod: "month",
		inputTokensPerRequest: answer.inputTokens,
		outputTokensPerRequest: answer.outputTokens,
		daysPerMonth: plan.profile?.scenarios.base.daysPerMonth ?? 30,
	});
	const { low, high } = plan.profile?.scenarios ?? {};
	return {
		scope: "project" as const,
		projectId,
		name: plan.profile?.name ?? "Base workload",
		scenarios: {
			base: at(answer.requests),
			...(low && requestsPerMonth(low) <= answer.requests ? { low: at(requestsPerMonth(low)) } : {}),
			...(high && requestsPerMonth(high) >= answer.requests ? { high: at(requestsPerMonth(high)) } : {}),
		},
		sources: answer.sources,
		assumptions: plan.profile?.assumptions ?? [],
	};
}
