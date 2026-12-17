import { describe, expect, it } from "vitest";
import { benchmarkSteps, type BenchmarkStepInput } from "./benchmark-steps";

function states(input: BenchmarkStepInput): string {
	return benchmarkSteps(input).map((step) => `${step.id}:${step.state}`).join(" ");
}

const ready = { datasetId: "d1", modelIds: ["m1", "m2"] };

describe("benchmarkSteps", () => {
	it("starts at the dataset", () => {
		expect(states({ status: "draft" })).toBe("dataset:current models:todo run:todo review:todo approve:todo");
	});

	it("asks for models once the dataset is set", () => {
		expect(states({ status: "draft", datasetId: "d1" })).toMatch(/^dataset:done models:current/);
		expect(states({ status: "draft", datasetId: "d1", shortlistedModelIds: ["m1"] })).toMatch(/models:done run:current/);
	});

	it("shows run progress and failures on the run step", () => {
		const running = benchmarkSteps({ ...ready, status: "running", progress: { completed: 3, total: 10 } });
		expect(running[2]).toMatchObject({ state: "current", detail: "Running · 3 of 10" });
		expect(benchmarkSteps({ ...ready, status: "failed" })[2].detail).toBe("Failed: run it again");
	});

	it("moves to review when the run completes, then to approval when submitted", () => {
		expect(states({ ...ready, status: "completed" })).toMatch(/run:done review:current approve:todo$/);
		const proposed = benchmarkSteps({ ...ready, status: "completed", recommendation: { status: "proposed" } });
		expect(proposed[4]).toMatchObject({ state: "current", detail: "Waiting for an approver" });
		const changes = benchmarkSteps({ ...ready, status: "completed", recommendation: { status: "changes_requested" } });
		expect(changes[4].detail).toBe("Changes requested");
	});

	it("goes back to review when a submission was rejected or withdrawn", () => {
		expect(states({ ...ready, status: "completed", recommendation: { status: "rejected" } })).toMatch(/review:current/);
	});

	it("marks every step done once a model is approved", () => {
		const steps = benchmarkSteps({ ...ready, status: "completed", approvedModel: { modelId: "m1" } });
		expect(steps.every((step) => step.state === "done")).toBe(true);
		expect(steps[4].detail).toBe("Approved");
	});
});
