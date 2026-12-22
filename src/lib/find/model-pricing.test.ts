import { describe, expect, it } from "vitest";
import { formatPriceFilterMax } from "../../components/registry/registry-filter-config";
import { formatModelPrice, formatPer1MPrice, hasKnownPrice, sortModelRows, type ModelSort } from "./model-pricing";

describe("model prices", () => {
	it("shows router prices as varying instead of a negative number", () => {
		const router = { input1kTokens: -1000, output1kTokens: -1000 };
		expect(hasKnownPrice(router)).toBe(false);
		expect(formatModelPrice(router)).toBe("Price varies (router)");
		expect(hasKnownPrice({ input1kTokens: 0, output1kTokens: 0 })).toBe(true);
	});

	it("shows prices per 1M tokens", () => {
		expect(formatModelPrice({ input1kTokens: 0.0025, output1kTokens: 0.015 })).toBe("$2.50 in / $15.00 out per 1M");
		expect(formatPriceFilterMax(0.005, 0.15)).toBe("≤ $5.00");
		expect(formatPriceFilterMax(0.15, 0.15)).toBe("Any");
	});

	it("never shows a priced model as $0", () => {
		expect(formatPer1MPrice(0.00004)).toBe("$0.04");
		expect(formatPer1MPrice(0.0000042)).toBe("$0.0042");
		expect(formatPer1MPrice(0)).toBe("$0");
		expect(formatPer1MPrice(-1000)).toBe("Varies");
	});
});

describe("model order", () => {
	const row = (modelName: string, input: number, contextWindow: number) => ({
		modelName,
		pricing: { input1kTokens: input, output1kTokens: input },
		contextWindow,
	});
	const rows = [row("Router", -1000, 2_000_000), row("GPT-10", 0.01, 1_000_000), row("GPT-9", 0.001, 100_000), row("Ada", 0.02, 8_000)];
	const names = (sort: ModelSort) => sortModelRows(rows, sort).map((item) => item.modelName);

	it("sorts by context or input price, with unknown prices last", () => {
		expect(names("context")).toEqual(["GPT-10", "GPT-9", "Ada", "Router"]);
		expect(names("input-price")).toEqual(["GPT-9", "GPT-10", "Ada", "Router"]);
	});

	it("sorts by name, counting numbers as numbers", () => {
		expect(names("name")).toEqual(["Ada", "GPT-9", "GPT-10", "Router"]);
	});
});
