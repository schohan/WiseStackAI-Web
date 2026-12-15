import { describe, expect, it } from "vitest";
import { collectionsContainingModel } from "./model-collection-api";

const collections = [
	{
		name: "Shortlist",
		inferenceIds: ["poolside/laguna-s-2.1:free", "openai/gpt-4o"],
		modelIds: ["catalog-laguna"],
	},
	{
		name: "Other set",
		inferenceIds: ["anthropic/claude-3"],
		modelIds: ["catalog-claude"],
	},
	{
		name: "Catalog only",
		inferenceIds: [],
		modelIds: ["catalog-laguna"],
	},
];

describe("collectionsContainingModel", () => {
	it("returns every collection that already includes the inference id", () => {
		expect(
			collectionsContainingModel(collections, "poolside/laguna-s-2.1:free").map(
				(collection) => collection.name,
			),
		).toEqual(["Shortlist"]);
	});

	it("also matches a catalog model id when the inference id is absent", () => {
		expect(
			collectionsContainingModel(collections, "missing/id", "catalog-laguna").map(
				(collection) => collection.name,
			),
		).toEqual(["Shortlist", "Catalog only"]);
	});

	it("returns nothing when the model is not in any collection", () => {
		expect(collectionsContainingModel(collections, "unknown/model")).toEqual([]);
	});
});
