import { describe, expect, it } from "vitest";
import { buildDashboardNotifications } from "./notifications";

describe("buildDashboardNotifications", () => {
	it("merges drift and evaluation events sorted by time", () => {
		const items = buildDashboardNotifications(
			[
				{
					alertId: "a1",
					type: "pricing",
					severity: "warning",
					status: "new",
					presetId: "ws1",
					presetName: "Support bot",
					message: "Price changed",
					detectedAt: "2026-06-01T12:00:00.000Z",
				},
			],
			[
				{
					_id: { toString: () => "ev1" },
					name: "June run",
					status: "completed",
					presetId: { toString: () => "ws2" },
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
		expect(items[0].href).toContain("/app/workspaces/ws2/evaluations/ev1");
	});
});
