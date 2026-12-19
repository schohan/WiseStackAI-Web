import { describe, expect, it } from "vitest";
import type { DriftAlertView } from "../drift-alerts";
import type { PromptWatchView } from "../prompt-watch-api";
import type { ProjectBenchmark } from "./types";
import { alertRowKey, attentionKeys, choiceRows } from "./watch-rows";

const model = { inferenceId: "m", displayName: "M", providerSlug: "p" };
const watch = (id: string, status: string) =>
	({ quickCompareId: id, choiceName: id, model, enabled: true, newModels: null, openAlert: null, lastCheck: { status, acceptedAt: null } }) as unknown as PromptWatchView;
const alert = (overrides: Partial<DriftAlertView>): DriftAlertView =>
	({ _id: "a", type: "pricing", status: "new", message: "", detectedAt: "x", ...overrides });

const rows = choiceRows([watch("q1", "changed"), watch("q2", "same")], [{ quickCompareId: "q3", choiceName: "q3", model }]);
const approved = [{ _id: "b1", runs: [{ _id: "r1" }] }, { _id: "b2" }] as ProjectBenchmark[];

describe("watch rows", () => {
	it("lists watched choices, then unwatched ones", () => {
		expect(rows.map((row) => [row.quickCompareId, row.watch !== null])).toEqual([["q1", true], ["q2", true], ["q3", false]]);
	});

	it("finds what needs a look among choices and approved models", () => {
		expect(attentionKeys(rows, approved, [alert({ benchmarkId: "b2" }), alert({ benchmarkId: "b1", status: "acknowledged" })]))
			.toEqual(["choice-q1", "approved-b2"]);
	});

	it("matches a linked alert to its own row only", () => {
		expect(alertRowKey(alert({ quickCompareId: "q2" }), rows, approved)).toBe("choice-q2");
		expect(alertRowKey(alert({ benchmarkId: "b1" }), rows, approved)).toBe("approved-b1");
		// A watch turned on from the run's results names the run.
		expect(alertRowKey(alert({ benchmarkId: "r1" }), rows, approved)).toBe("approved-b1");
		expect(alertRowKey(alert({ quickCompareId: "gone" }), rows, approved)).toBeNull();
	});
});
