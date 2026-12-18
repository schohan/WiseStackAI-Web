import { describe, expect, it } from "vitest";
import { buildDashboardNotifications, driftAlertTitle } from "./notifications";

describe("buildDashboardNotifications", () => {
	it("merges drift and benchmark events sorted by time", () => {
		const items = buildDashboardNotifications(
			[
				{
					alertId: "a1",
					type: "pricing",
					severity: "warning",
					status: "new",
					projectId: "ws1",
					projectName: "Support bot",
					message: "Price changed",
					detectedAt: "2026-06-01T12:00:00.000Z",
				},
			],
			[
				{
					_id: { toString: () => "ev1" },
					name: "June run",
					status: "completed",
					projectId: { toString: () => "ws2" },
					completedAt: new Date("2026-06-03T10:00:00.000Z"),
					recommendations: {
						selectedTier: "balanced",
						selectedModel: { modelName: "GPT-4", providerName: "OpenAI" },
					},
				},
			],
		);

		expect(items).toHaveLength(2);
		expect(items[0].id).toBe("eval-done:ev1");
		expect(items[1].id).toBe("drift:a1");
		expect(items[0].href).toContain("/app/projects/ws2/benchmark/ev1");
		// A model choice watch's alert has no benchmark: it opens the project's Watches.
		expect(items[1].href).toBe("/app/projects/ws1/watches");
	});
});

describe("buildDashboardNotifications run records", () => {
	it("links a finished run straight to its results", () => {
		const [item] = buildDashboardNotifications([], [
			{
				_id: { toString: () => "run1" },
				name: "June run",
				status: "completed",
				projectId: { toString: () => "ws2" },
				definitionId: { toString: () => "def1" },
				completedAt: new Date("2026-06-03T10:00:00.000Z"),
			},
		]);
		expect(item.href).toBe("/app/projects/ws2/benchmark/def1/runs/run1");
	});
});

describe("driftAlertTitle", () => {
	it("names the project and the scenario of the watched approval", () => {
		expect(driftAlertTitle({ projectName: "Support bot", scenarioId: "DOC_QA" })).toBe("Support bot · Document Q&A");
		expect(driftAlertTitle({ projectName: "Support bot", scenarioId: null })).toBe("Support bot");
		expect(driftAlertTitle({ scenarioId: undefined })).toBe("Project drift");
	});
});
