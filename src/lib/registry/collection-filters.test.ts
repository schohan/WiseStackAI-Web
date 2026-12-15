import { describe, expect, it } from "vitest";
import {
	ORG_WIDE_TEAM,
	collectionMatchesListFilter,
	filterModelCollections,
	type CollectionFilterSource,
} from "./collection-filters";

const collections: CollectionFilterSource[] = [
	{
		name: "Support chat",
		description: "Fast models for ticket replies",
		teamId: "team-a",
		createdBy: "ada",
		creator: { name: "Ada Lovelace", email: "ada@example.com" },
		teamName: "Platform",
	},
	{
		name: "Finance review",
		description: "Long-context models",
		teamId: "team-b",
		createdBy: "grace",
		creator: { email: "grace@example.com" },
		teamName: "Finance",
	},
	{
		name: "Org defaults",
		description: "Shared shortlist",
		teamId: null,
		createdBy: "ada",
		creator: { name: "Ada Lovelace" },
	},
];

describe("collectionMatchesListFilter", () => {
	it("matches keywords in the name or the description", () => {
		const filter = { query: "ticket", ownerId: "", teamId: "" };
		expect(collectionMatchesListFilter(collections[0], filter)).toBe(true);
		expect(collectionMatchesListFilter(collections[1], filter)).toBe(false);
		expect(collectionMatchesListFilter(collections[0], { ...filter, query: "support chat" })).toBe(
			true,
		);
		expect(collectionMatchesListFilter(collections[1], { ...filter, query: "long context" })).toBe(
			true,
		);
	});

	it("filters by owner and team", () => {
		expect(
			collectionMatchesListFilter(collections[1], { query: "", ownerId: "grace", teamId: "" }),
		).toBe(true);
		expect(
			collectionMatchesListFilter(collections[0], { query: "", ownerId: "grace", teamId: "" }),
		).toBe(false);
		expect(
			collectionMatchesListFilter(collections[0], { query: "", ownerId: "", teamId: "team-a" }),
		).toBe(true);
		expect(
			collectionMatchesListFilter(collections[2], {
				query: "",
				ownerId: "",
				teamId: ORG_WIDE_TEAM,
			}),
		).toBe(true);
		expect(
			collectionMatchesListFilter(collections[0], {
				query: "",
				ownerId: "",
				teamId: ORG_WIDE_TEAM,
			}),
		).toBe(false);
	});

	it("requires every keyword and sorts the remaining collections by name", () => {
		expect(
			collectionMatchesListFilter(collections[0], {
				query: "ticket finance",
				ownerId: "",
				teamId: "",
			}),
		).toBe(false);

		const filtered = filterModelCollections(collections, {
			query: "",
			ownerId: "ada",
			teamId: "",
		});
		expect(filtered.map((collection) => collection.name)).toEqual(["Org defaults", "Support chat"]);
	});
});
