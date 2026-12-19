import { describe, expect, it } from "vitest";
import { chosenAnswer } from "./chosen-answer";

type Match = Parameters<typeof chosenAnswer>[0];
const part = (text: string) => ({
	outputs: [{ inferenceId: "a/one", text }] as unknown as Match["outputs"],
	models: [{ inferenceId: "a/one", displayName: "One" }] as unknown as Match["models"],
});

describe("chosenAnswer", () => {
	it("gives what the chosen model answered, and nothing when no model is chosen", () => {
		expect(chosenAnswer({ prompt: "p", winnerInferenceId: "a/one", ...part("Sorry.") })).toEqual({ answer: { text: "Sorry.", modelName: "One" } });
		expect(chosenAnswer({ prompt: "p", ...part("Sorry.") })).toEqual({});
		expect(chosenAnswer({ prompt: "p", winnerInferenceId: "a/one", ...part(" ") })).toEqual({});
	});

	it("reads the run the choice came from, only while its prompt is still the one shown", () => {
		const runs = [{ id: "r1", prompt: "p", ...part("First") }] as unknown as Match["runs"];
		const match = { winnerInferenceId: "a/one", winnerRunId: "r1", runs, ...part("Latest") };
		expect(chosenAnswer({ ...match, prompt: "p" }).answer?.text).toBe("First");
		expect(chosenAnswer({ ...match, prompt: "changed" })).toEqual({});
	});
});
