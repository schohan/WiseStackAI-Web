import { describe, expect, it } from "vitest";
import { pendingProposal } from "./pending-proposal";
import type { ProjectBenchmark, ProjectBenchmarkRun, ProjectRecommendation } from "./types";

function proposal(status: ProjectRecommendation["status"], proposedAt: string): ProjectRecommendation {
	return { modelId: "m1", tier: "performance", status, proposedAt, proposedBy: "u1" };
}

function run(id: string, recommendation?: ProjectRecommendation): ProjectBenchmarkRun {
	return { _id: id, status: "completed", createdAt: "2026-12-01", updatedAt: "2026-12-01", ...(recommendation ? { recommendation } : {}) };
}

function benchmark(fields: Partial<ProjectBenchmark>): ProjectBenchmark {
	return { _id: "b1", name: "B", status: "active", createdAt: "2026-12-01", updatedAt: "2026-12-01", ...fields };
}

describe("pendingProposal", () => {
	it("finds a proposal submitted from a run", () => {
		const found = pendingProposal(benchmark({ runs: [run("r1", proposal("proposed", "2026-12-02"))] }));
		expect(found).toMatchObject({ runId: "r1", proposal: { status: "proposed" } });
	});

	it("finds one on the benchmark itself (approved without a benchmark)", () => {
		const found = pendingProposal(benchmark({ kind: "decision", recommendation: proposal("changes_requested", "2026-12-02") }));
		expect(found?.runId).toBeUndefined();
		expect(found?.proposal.status).toBe("changes_requested");
	});

	it("ignores decided proposals and picks the newest waiting one", () => {
		const found = pendingProposal(benchmark({
			runs: [run("r2", proposal("proposed", "2026-12-05")), run("r1", proposal("rejected", "2026-12-06")), run("r0", proposal("proposed", "2026-12-03"))],
		}));
		expect(found?.runId).toBe("r2");
		expect(pendingProposal(benchmark({ runs: [run("r1", proposal("withdrawn", "2026-12-02"))] }))).toBeNull();
	});

	it("drops a proposal older than the current approval, keeps a newer one", () => {
		const approvedModel = { modelId: "m1", tier: "performance", acceptedAt: "2026-12-04" };
		expect(pendingProposal(benchmark({ approvedModel, runs: [run("r1", proposal("proposed", "2026-12-03"))] }))).toBeNull();
		expect(pendingProposal(benchmark({ approvedModel, runs: [run("r2", proposal("proposed", "2026-12-05"))] }))?.runId).toBe("r2");
	});
});
