import { describe, expect, it } from "vitest";
import { decisionName, shownRecordName } from "./decision-name";

describe("shownRecordName", () => {
	it("gives older decisions today's wording and leaves other names alone", () => {
		expect(shownRecordName("GPT X, picked without a benchmark")).toBe(decisionName("GPT X"));
		expect(shownRecordName(decisionName("GPT X"))).toBe(decisionName("GPT X"));
		expect(shownRecordName("Emails picked without a benchmark, v2")).toBe("Emails picked without a benchmark, v2");
	});
});
