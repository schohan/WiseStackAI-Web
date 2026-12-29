import { describe, expect, it } from "vitest";
import { currentApprovalFor, switchingText } from "./current-model";
import type { ProjectBenchmark } from "./types";

const record = (id: string, scenarioId: string | undefined, supersededAt?: string) =>
	({ _id: id, scenarioId, approvedModel: { modelId: `m-${id}`, tier: "manual", acceptedAt: "2026-12-01", ...(supersededAt ? { supersededAt } : {}) } }) as ProjectBenchmark;
const facts = (over: object) => ({ name: "A", costUsd: 0.01, latencyMs: 1000, score: 0.9, ...over });

describe("currentApprovalFor", () => {
	it("finds the approval that stands for the scenario; no scenario is General", () => {
		const records = [record("old", "chat", "2026-12-02"), record("new", "chat"), record("general", undefined)];
		expect(currentApprovalFor(records, "chat")?._id).toBe("new");
		expect(currentApprovalFor(records, null)?._id).toBe("general");
		expect(currentApprovalFor(records, "images")).toBeNull();
	});
});

describe("switchingText", () => {
	it("compares score, cost and speed", () => {
		expect(switchingText(facts({ costUsd: 0.0062, latencyMs: 1200, score: 0.942 }), facts({}))).toBe("4.2 points higher on the dataset, 38% cheaper, 20% slower");
		expect(switchingText(facts({ costUsd: 0.021, latencyMs: 700, score: 0.9 }), facts({}))).toBe("same dataset score, 2.1× the cost, 30% faster");
		expect(switchingText(facts({ costUsd: 0.0102, latencyMs: 12_000, score: null }), facts({}))).toBe("about the same cost, 12× the wait");
	});

	it("says nothing when nothing can be compared", () => {
		expect(switchingText(facts({ costUsd: null, latencyMs: null, score: null }), facts({}))).toBeNull();
	});
});
