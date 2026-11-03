import { describe, expect, it } from "vitest";
import {
	canSelectEvaluationStep,
	evaluationStepBlockedReason,
	type EvaluationStepGate,
} from "./evaluation-creation-steps";

const empty: EvaluationStepGate = { name: "", modelCount: 0, hasDataset: false };

describe("canSelectEvaluationStep", () => {
	it("always allows Details and locks everything else until a title exists", () => {
		expect(canSelectEvaluationStep("details", empty)).toBe(true);
		expect(canSelectEvaluationStep("models", empty)).toBe(false);
		expect(canSelectEvaluationStep("dataset", empty)).toBe(false);
		expect(canSelectEvaluationStep("run", empty)).toBe(false);
		expect(evaluationStepBlockedReason("models", empty)).toBe("Add an evaluation title first");
	});

	it("unlocks Models once a title is set, and Dataset once a model is selected", () => {
		const named: EvaluationStepGate = { name: "  Q4 comparison  ", modelCount: 0, hasDataset: false };
		expect(canSelectEvaluationStep("models", named)).toBe(true);
		expect(canSelectEvaluationStep("dataset", named)).toBe(false);
		expect(evaluationStepBlockedReason("dataset", named)).toBe("Select at least one model first");

		const withModels: EvaluationStepGate = { ...named, modelCount: 2 };
		expect(canSelectEvaluationStep("dataset", withModels)).toBe(true);
		expect(canSelectEvaluationStep("run", withModels)).toBe(false);
		expect(evaluationStepBlockedReason("run", withModels)).toBe("Attach a dataset first");
	});

	it("unlocks Run only after a dataset is attached", () => {
		const ready: EvaluationStepGate = { name: "Q4 comparison", modelCount: 1, hasDataset: true };
		expect(canSelectEvaluationStep("run", ready)).toBe(true);
		expect(evaluationStepBlockedReason("run", ready)).toBeNull();
	});
});
