import { describe, expect, it } from "vitest";
import { buildProjectStages, NO_ACCESS_REASON } from "./project-stages";
import type { ProjectBenchmark } from "./types";

const base: ProjectBenchmark = {
	_id: "b1",
	name: "Bench",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};
const full = { quickCompare: true, benchmarks: true };

function byId(stages: ReturnType<typeof buildProjectStages>) {
	return Object.fromEntries(stages.map((stage) => [stage.id, stage]));
}

describe("buildProjectStages", () => {
	it("lists Overview then five numbered stages with stage routes", () => {
		const stages = buildProjectStages("ws1", full);
		expect(stages.map((stage) => [stage.id, stage.number, stage.href])).toEqual([
			["overview", null, "/app/projects/ws1"],
			["prompt", 1, "/app/projects/ws1/prompt"],
			["shortlist", 2, "/app/projects/ws1/shortlist"],
			["benchmark", 3, "/app/projects/ws1/benchmark"],
			["decide", 4, "/app/projects/ws1/decide"],
			["monitor", 5, "/app/projects/ws1/monitor"],
		]);
	});

	it("locks Decide until a shortlist exists and Monitor until a model is approved", () => {
		const stages = byId(buildProjectStages("ws1", full));
		expect(stages.prompt.state).toBe("open");
		expect(stages.shortlist.state).toBe("open");
		expect(stages.benchmark.state).toBe("open");
		expect(stages.decide).toMatchObject({
			state: "locked",
			reason: "Run a Quick Compare first.",
			unlock: { href: "/app/projects/ws1/shortlist/new" },
		});
		expect(stages.monitor).toMatchObject({ state: "locked", reason: "Approve a model in Decide first." });
		expect(stages.monitor.unlock).toBeUndefined();
	});

	it("opens Decide after a Quick Compare and points Monitor's unlock at Decide", () => {
		const stages = byId(buildProjectStages("ws1", full, [], [{ _id: "q1", status: "completed" }]));
		expect(stages.shortlist.done).toBe(true);
		expect(stages.decide.state).toBe("open");
		expect(stages.monitor.unlock).toEqual({ label: "Open Decide", href: "/app/projects/ws1/decide" });
	});

	it("opens Monitor once a benchmark has an approved model", () => {
		const approved: ProjectBenchmark = {
			...base,
			shortlistedModelIds: ["m1"],
			approvedModel: { modelId: "m1", tier: "balanced", acceptedAt: "2024-01-02T00:00:00.000Z" },
		} as ProjectBenchmark;
		const stages = byId(buildProjectStages("ws1", full, [approved]));
		expect(stages.decide).toMatchObject({ state: "open", done: true });
		expect(stages.monitor.state).toBe("open");
		expect(stages.monitor.done).toBe(false);
	});

	it("locks Shortlist until a prompt is pinned, unless Quick Compares already exist", () => {
		const unpinned = byId(buildProjectStages("ws1", full, [], [], { hasPinnedPrompt: false }));
		expect(unpinned.shortlist).toMatchObject({
			state: "locked",
			reason: "Set a default prompt first.",
			unlock: { href: "/app/projects/ws1/prompt" },
		});
		expect(unpinned.prompt.done).toBe(false);

		const pinned = byId(buildProjectStages("ws1", full, [], [], { hasPinnedPrompt: true }));
		expect(pinned.shortlist.state).toBe("open");
		expect(pinned.prompt.done).toBe(true);

		const existing = byId(
			buildProjectStages("ws1", full, [], [{ _id: "q1", status: "completed" }], { hasPinnedPrompt: false }),
		);
		expect(existing.shortlist.state).toBe("open");

		const unknown = byId(buildProjectStages("ws1", full));
		expect(unknown.shortlist.state).toBe("open");
	});

	it("keeps stages the viewer cannot use visible with a reason", () => {
		const stages = byId(buildProjectStages("ws1", { quickCompare: false, benchmarks: false }));
		for (const id of ["shortlist", "benchmark", "decide", "monitor"]) {
			expect(stages[id]).toMatchObject({ state: "no-access", reason: NO_ACCESS_REASON });
		}
		expect(stages.overview.state).toBe("open");
		expect(stages.prompt.state).toBe("open");
	});
});

describe("a model approved without a benchmark", () => {
	it("marks Benchmark skipped, not done, and unlocks Monitor", () => {
		const decision: ProjectBenchmark = {
			...base,
			kind: "decision",
			status: "active",
			approvedModel: {
				modelId: "m1",
				tier: "manual",
				acceptedAt: "2026-11-30T00:00:00.000Z",
				withoutBenchmark: { reason: "Internal tool with low risk", quickCompareId: "q1", modelName: "M" },
			},
		};
		const stages = byId(buildProjectStages("ws1", full, [decision], [{ _id: "q1", status: "completed" }], { hasPinnedPrompt: true }));
		expect(stages.benchmark).toMatchObject({ done: false, skipped: true, state: "open" });
		expect(stages.decide.done).toBe(true);
		expect(stages.monitor.state).toBe("open");
	});
});
