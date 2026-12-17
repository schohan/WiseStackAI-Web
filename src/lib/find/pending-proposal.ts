import type { ProjectBenchmark, ProjectRecommendation } from "./types";

/** A model submitted for approval and not yet decided. */
export interface PendingProposal {
	proposal: ProjectRecommendation;
	/** The run it was submitted from; absent when it sits on the benchmark itself (approvals without a benchmark). */
	runId?: string;
}

function waiting(proposal: ProjectRecommendation | undefined): proposal is ProjectRecommendation {
	return proposal?.status === "proposed" || proposal?.status === "changes_requested";
}

/**
 * The proposal of this benchmark that waits for a decision. A proposal made from run results stays on
 * that run (only the approval is copied to the benchmark), so the runs are read too, newest first. A
 * proposal older than the benchmark's current approval no longer counts.
 */
export function pendingProposal(benchmark: ProjectBenchmark): PendingProposal | null {
	const candidates: PendingProposal[] = [];
	if (waiting(benchmark.recommendation)) candidates.push({ proposal: benchmark.recommendation });
	for (const run of benchmark.runs ?? []) {
		if (waiting(run.recommendation)) candidates.push({ proposal: run.recommendation, runId: run._id });
	}
	const approvedAt = benchmark.approvedModel ? Date.parse(benchmark.approvedModel.acceptedAt) : null;
	const latest = candidates
		.filter((item) => approvedAt === null || Date.parse(item.proposal.proposedAt) > approvedAt)
		.sort((a, b) => Date.parse(b.proposal.proposedAt) - Date.parse(a.proposal.proposedAt))[0];
	return latest ?? null;
}
