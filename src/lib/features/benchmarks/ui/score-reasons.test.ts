import { describe, expect, it } from "vitest";
import { scoreReason } from "./score-reasons";

const answer = (overrides: Partial<Parameters<typeof scoreReason>[1]> = {}) => ({
	actualOutput: "Travel over $2,000 needs approval from your director",
	expectedOutput: "Travel over $2,000 needs approval from your director and the finance business partner.",
	metadata: {},
	...overrides,
});

describe("score reasons", () => {
	it("names the expected words an overlap score missed", () => {
		expect(scoreReason("accuracy", answer())).toBe("Missing from the answer: and, the, finance, business, partner.");
		expect(scoreReason("completeness", answer({ actualOutput: answer().expectedOutput }))).toBe("Uses every word of the expected answer.");
	});

	it("shortens a long list of missing words", () => {
		const expectedOutput = Array.from({ length: 15 }, (_, index) => `word${index}`).join(" ");
		expect(scoreReason("accuracy", answer({ actualOutput: "", expectedOutput }))).toMatch(/word11 and 3 more\.$/);
	});

	it("uses the judge's reason, and says when a metric wasn't scored", () => {
		const evaluatorEvidence = { metrics: {
			answer_relevancy: { score: 0, reason: "Talks about holidays, not travel approval." },
			faithfulness: { verdict: "not_scored", reason: "no retrieved context" },
		} };
		expect(scoreReason("answer_relevancy", answer({ evaluatorEvidence }))).toBe("Talks about holidays, not travel approval.");
		expect(scoreReason("faithfulness", answer({ metadata: { evaluatorEvidence } }))).toBe("Not scored: no retrieved context");
	});

	it("has nothing to add for criteria or metrics without evidence", () => {
		expect(scoreReason("rubric_score", answer({ evaluatorEvidence: { metrics: { rubric_score: { reason: "x" } } } }))).toBeNull();
		expect(scoreReason("answer_relevancy", answer())).toBeNull();
		expect(scoreReason("accuracy", answer({ expectedOutput: "" }))).toBeNull();
	});
});
