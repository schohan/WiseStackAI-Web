import { describe, expect, it } from "vitest";
import { matchesModelSearch } from "./model-search";

const gpt = ["OpenAI: GPT-5.4", "OpenAI", "openai/gpt-5.4"];
const flash = ["Google: Gemini 3.5 Flash Lite", "Google", "google/gemini-3.5-flash-lite"];

describe("model search", () => {
	it("ignores punctuation and spacing", () => {
		for (const query of ["gpt 5.4", "GPT-5.4", "gpt5.4", "openai/gpt", "openai: gpt", "  "]) {
			expect(matchesModelSearch(query, gpt), query).toBe(true);
		}
	});

	it("finds words in any order, across name, creator and id", () => {
		expect(matchesModelSearch("google flash", flash)).toBe(true);
		expect(matchesModelSearch("flash google 3.5", flash)).toBe(true);
		expect(matchesModelSearch("google opus", flash)).toBe(false);
	});

	it("keeps version numbers apart", () => {
		expect(matchesModelSearch("gpt 5.4", ["OpenAI: GPT-4.5"])).toBe(false);
		expect(matchesModelSearch("5.4", ["Model 54K"])).toBe(false);
	});

	it("copes with missing fields", () => {
		expect(matchesModelSearch("gpt", [undefined, "GPT"])).toBe(true);
	});
});
