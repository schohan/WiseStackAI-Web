import { describe, expect, it } from "vitest";
import { benchmarkStanding } from "./benchmark-standing";
import type { ProjectBenchmark, ProjectBenchmarkRun } from "../../../find/types";

const benchmark = { _id: "b1", name: "Bench", status: "active", updatedAt: "2026-12-01T00:00:00.000Z" } as ProjectBenchmark;
const run = (over: Partial<ProjectBenchmarkRun>): ProjectBenchmarkRun =>
	({ _id: "r1", status: "completed", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", ...over }) as ProjectBenchmarkRun;
const proposal = (status: "proposed" | "changes_requested") => ({ modelId: "m1", tier: "balanced", status, proposedAt: "2026-12-02T00:00:00.000Z", proposedBy: "u1" });

describe("benchmarkStanding", () => {
	it("puts archived and running first", () => {
		expect(benchmarkStanding({ ...benchmark, status: "archived" }, [run({ status: "running" })]).kind).toBe("archived");
		expect(benchmarkStanding(benchmark, [run({ status: "queued" }), run({ _id: "r0" })]).kind).toBe("running");
	});

	it("reads a draft and its missing setup", () => {
		expect(benchmarkStanding({ ...benchmark, status: "draft" }, [], ["a dataset"])).toEqual({ kind: "draft", missing: ["a dataset"] });
	});

	it("reads a proposal waiting on a run", () => {
		const standing = benchmarkStanding(benchmark, [run({ recommendation: proposal("proposed") })]);
		expect(standing.kind).toBe("awaiting");
		expect(standing.kind === "awaiting" && standing.runId).toBe("r1");
		expect(benchmarkStanding(benchmark, [run({ recommendation: proposal("changes_requested") })]).kind).toBe("changes");
	});

	it("reads an approval, watched or not", () => {
		const approvedModel = { modelId: "m1", tier: "balanced", acceptedAt: "2026-12-03T00:00:00.000Z" } as ProjectBenchmark["approvedModel"];
		expect(benchmarkStanding({ ...benchmark, approvedModel }, [run({})]).kind).toBe("approved");
		expect(benchmarkStanding({ ...benchmark, approvedModel, driftWatch: { enabled: true } }, [run({})]).kind).toBe("watching");
	});

	it("names the leading model when results wait for a choice", () => {
		const standing = benchmarkStanding(benchmark, [
			run({ summary: { modelResults: [{ modelId: "m2", rank: 2, scores: {} }, { modelId: "m1", rank: 1, scores: { accuracy: 0.8 } }] } }),
		]);
		expect(standing.kind === "results" && standing.leader?.modelId).toBe("m1");
	});

	it("reads a failed latest run and a benchmark never run", () => {
		expect(benchmarkStanding(benchmark, [run({ status: "failed" }), run({ _id: "r0" })]).kind).toBe("failed");
		expect(benchmarkStanding(benchmark, []).kind).toBe("ready");
	});
});
