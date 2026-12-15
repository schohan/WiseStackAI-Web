import { describe, expect, it } from "vitest";
import { decisionCandidates, reasonProblem } from "./decide-without-benchmark";

const model = (inferenceId: string, displayName = inferenceId) => ({ inferenceId, displayName });

describe("decisionCandidates", () => {
	it("lists winners first, then each other model once, from finished unarchived Quick Compares", () => {
		const candidates = decisionCandidates([
			{ _id: "q1", prompt: "Summarise the ticket", status: "completed", winnerInferenceId: "b", models: [model("a", "A"), model("b", "B")] },
			{ _id: "q2", name: "Older run", prompt: "x", status: "completed", models: [model("a", "A")], runs: [{ models: [model("c", "C")] }] },
			{ _id: "q3", prompt: "Running", status: "running", models: [model("d", "D")] },
			{ _id: "q4", prompt: "Archived", status: "completed", archivedAt: "2026-01-01", winnerInferenceId: "e", models: [model("e", "E")] },
		]);
		expect(candidates.map((candidate) => [candidate.key, candidate.winner])).toEqual([
			["q1|b", true],
			["q1|a", false],
			["q2|c", false],
		]);
		expect(candidates[0].label).toBe("B · winner of “Summarise the ticket”");
		expect(candidates[2].label).toBe("C · from “Older run”");
	});

	it("asks for a real reason", () => {
		expect(reasonProblem("  ")).toBe("Explain why no benchmark was run.");
		expect(reasonProblem("too short")).toMatch(/at least 20/);
		expect(reasonProblem("Internal tool, low risk, deadline Friday")).toBeNull();
	});
});
