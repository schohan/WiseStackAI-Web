import { describe, expect, it } from "vitest";
import { approvalEvidence, approvalSummary, evidenceText, type ApprovalFacts } from "./approval-evidence";
import type { ProjectBenchmark } from "./find/types";

function test(id: string, cases: number, over: object = {}): ProjectBenchmark {
	return {
		_id: id, name: id, status: "active", createdAt: "2026-12-01", updatedAt: "2026-12-01", sourceMatch: { matchId: "cmp", prompt: "" },
		runs: [{
			_id: `${id}-run`, status: "completed", createdAt: "2026-12-01", updatedAt: "2026-12-01", progress: { completed: cases * 2, total: cases * 2 },
			modelSnapshots: [{ modelId: "a", displayName: "A" }, { modelId: "b", displayName: "B" }],
			summary: { modelResults: [{ modelId: "a", rank: 1, scores: { accuracy: 0.9 } }, { modelId: "b", rank: 2, scores: { accuracy: 0.8 } }] },
		}],
		...over,
	} as unknown as ProjectBenchmark;
}
const decision = (quickCompareId: string) =>
	({ _id: "d", name: "d", kind: "decision", status: "active", createdAt: "", updatedAt: "", approvedModel: { modelId: "a", tier: "manual", acceptedAt: "", withoutBenchmark: { quickCompareId, reason: "", modelName: "A" } } }) as unknown as ProjectBenchmark;

describe("evidence labels", () => {
	it("counts prompts and votes, or cases", () => {
		expect(evidenceText({ votes: 1 })).toBe("1 prompt, 1 vote");
		expect(evidenceText({ cases: 200 })).toBe("200 cases");
	});

	it("is limited without a dataset test, or on fewer than 20 cases", () => {
		expect(approvalEvidence(test("t", 200), [], "a")).toEqual({ text: "200 cases", limited: false });
		expect(approvalEvidence(test("t", 19), [], "a")).toEqual({ text: "19 cases", limited: true });
		expect(approvalEvidence(decision("other"), [test("t", 200)], "a")).toEqual({ text: "No dataset test", limited: true });
	});

	it("counts the comparison's own dataset test for a model chosen on the comparison", () => {
		expect(approvalEvidence(decision("cmp"), [test("t", 50)], "a")).toEqual({ text: "50 cases", limited: false });
	});
});

describe("approvalSummary", () => {
	const facts: ApprovalFacts = {
		mustHaves: { maxAvgLatencyMs: 2000, perRequestUsd: 0.01 }, latencyMs: 1500, costUsd: 0.004, monthlyUsd: 40, cases: 200, score: "Accuracy 91.0%",
		passed: { passed: 200, total: 200, costUsd: 0.004 },
		passMark: 80,
	};

	it("finds no risk in a model that passes everything", () => {
		const summary = approvalSummary(facts);
		expect(summary.risks).toEqual([]);
		expect(summary.evidence).toEqual({ limited: false, lines: ["200 cases: Accuracy 91.0%", "200 of 200 answers passed, with no score under 80%"] });
		expect(summary.cost).toEqual(["$40.00 a month, projected", "$0.004 a request", "$0.004 per passed case"]);
		expect(summary.mustHaves.checks.map((check) => check.state)).toEqual(["met", "met"]);
	});

	it("lists what an approver should weigh", () => {
		const { risks, evidence } = approvalSummary({
			...facts, latencyMs: 3200, monthlyUsd: null, cases: null, score: null, passed: undefined, votes: { won: 2, counted: 3 }, better: { name: "B", score: "Accuracy 95.0%" },
		});
		expect(evidence).toEqual({ limited: true, lines: ["No dataset test", "1 prompt, 3 votes: preferred in 2"] });
		expect(risks).toEqual([
			"It doesn't meet every must-have.",
			"Limited evidence: it was compared on one prompt, not tested on a dataset.",
			"B scored higher: Accuracy 95.0%.",
			"No monthly cost: the project has no estimate of its volume.",
		]);
	});
});
