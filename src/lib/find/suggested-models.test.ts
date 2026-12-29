import { describe, expect, it } from "vitest";
import { pickSuggestedModels, type SuggestionCandidate } from "./suggested-models";

function model(id: string, creator: string, price: number | null = 0.01): SuggestionCandidate {
	return {
		modelId: `cat-${id}`,
		inferenceId: id,
		creator,
		pricing: price === null ? { input1kTokens: -1, output1kTokens: -1 } : { input1kTokens: price / 2, output1kTokens: price / 2 },
	};
}

const ids = (picks: { modelId: string }[]) => picks.map((pick) => pick.modelId);

describe("pickSuggestedModels", () => {
	it("picks the best, the best from another creator, and a cheaper one near the top", () => {
		const picks = pickSuggestedModels(
			["a1", "a2", "b1", "c1", "d1"],
			[model("a1", "A", 0.04), model("a2", "A", 0.03), model("b1", "B", 0.05), model("c1", "C", 0.01), model("d1", "D", 0.002)],
		);
		expect(picks).toEqual([
			{ modelId: "cat-a1", reason: "Highest rated" },
			{ modelId: "cat-b1", reason: "Highest rated from another creator" },
			{ modelId: "cat-d1", reason: "Lower cost, still highly rated" },
		]);
	});

	it("never suggests a model the person can't use here", () => {
		expect(ids(pickSuggestedModels(["blocked", "a", "b"], [model("a", "A"), model("b", "B")]))).toEqual(["cat-a", "cat-b"]);
	});

	it("doesn't reach down the ranking for a cheap model", () => {
		const names = Array.from({ length: 12 }, (_, index) => `m${index}`);
		const picks = pickSuggestedModels(names, names.map((name, index) => model(name, name, index === 11 ? 0.0001 : 0.01)));
		expect(ids(picks)).toEqual(["cat-m0", "cat-m1", "cat-m2"]);
		expect(picks[2]?.reason).toBe("Next highest rated");
	});

	it("leaves out routers, and doesn't call a price of 0 cheaper", () => {
		const picks = pickSuggestedModels(["router", "a", "b", "free"], [model("router", "R", null), model("a", "A"), model("b", "B"), model("free", "F", 0)]);
		expect(ids(picks)).toEqual(["cat-a", "cat-b", "cat-free"]);
		expect(picks[2]?.reason).toBe("Next highest rated");
	});

	it("suggests nothing without a ranking", () => {
		expect(pickSuggestedModels([], [model("a", "A")])).toEqual([]);
	});
});
