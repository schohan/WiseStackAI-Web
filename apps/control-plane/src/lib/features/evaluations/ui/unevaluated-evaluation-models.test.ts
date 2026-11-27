import { describe, expect, it } from "vitest";
import { unevaluatedModelIds } from "./unevaluated-evaluation-models";

describe("unevaluatedModelIds", () => {
	it("returns assigned models that have no evaluation run", () => {
		expect(
			unevaluatedModelIds(
				["evaluated-a", "evaluated-b", "assigned-only"],
				["evaluated-a", "evaluated-b"],
			),
		).toEqual(["assigned-only"]);
	});

	it("ignores blanks and duplicate assignments", () => {
		expect(
			unevaluatedModelIds(["", "new-model", "new-model"], []),
		).toEqual(["new-model"]);
	});
});
