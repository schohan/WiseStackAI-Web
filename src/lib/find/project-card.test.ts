import { describe, expect, it } from "vitest";
import { buildProjectCardView } from "./project-card";
import type { Project, ProjectBenchmark } from "./types";

const project: Project = {
	_id: "p1",
	name: "Support bot",
	teamId: "t1",
	visibility: "team",
	createdBy: "u1",
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-02T00:00:00.000Z",
};

const benchmark: ProjectBenchmark = {
	_id: "b1",
	name: "Routing",
	status: "draft",
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-03T00:00:00.000Z",
};

const quickCompares = { total: 2, completed: 1, running: 0, withChoice: 0, lastUpdatedAt: "2026-01-05T00:00:00.000Z" };

describe("buildProjectCardView", () => {
	it("calls an empty project not started, and suggests comparing models", () => {
		const view = buildProjectCardView(project);
		expect(view.status).toEqual({ label: "Not started", tone: "neutral" });
		expect(view.hint).toEqual({ label: "Compare models", href: "/app/projects/p1/compare/new" });
		expect(view.comparisonCount).toBe(0);
		expect(view.choiceCount).toBe(0);
		expect(view.benchmarkCount).toBe(0);
		expect(view.watchCount).toBe(0);
		expect(view.approvedModel).toBeNull();
		expect(view.lastActivityAt).toBe(project.updatedAt);
	});

	it("suggests choosing a model once a comparison has finished without one", () => {
		const view = buildProjectCardView(project, [], quickCompares);
		expect(view.status.label).toBe("In progress");
		expect(view.hint).toEqual({ label: "Choose a model", href: "/app/projects/p1" });
		expect(view.comparisonCount).toBe(2);
		expect(view.lastActivityAt).toBe(quickCompares.lastUpdatedAt);
	});

	it("suggests nothing once a model is chosen, and never for a benchmark-only project", () => {
		const chosen = buildProjectCardView(project, [], { ...quickCompares, withChoice: 1 });
		expect(chosen.hint).toBeNull();
		expect(chosen.choiceCount).toBe(1);
		expect(buildProjectCardView(project, [benchmark]).hint).toBeNull();
	});

	it("shows running work from Quick Compares and benchmark runs", () => {
		const running: ProjectBenchmark = {
			...benchmark,
			status: "active",
			runs: [{ _id: "r1", status: "running", createdAt: "x", updatedAt: "x" }],
		};
		const view = buildProjectCardView(project, [running], { ...quickCompares, running: 1 });
		expect(view.runningCount).toBe(2);
		expect(view.status).toEqual({ label: "Running", tone: "info" });
	});

	it("names the current approved model and says when drift watch is on", () => {
		const approved: ProjectBenchmark = {
			...benchmark,
			status: "completed",
			approvedModel: { modelId: "openai/gpt-4o-mini", tier: "budget", acceptedAt: "2026-01-04T00:00:00.000Z" },
			driftWatch: { enabled: true },
			runs: [
				{
					_id: "r1",
					status: "completed",
					modelSnapshots: [{ modelId: "openai/gpt-4o-mini", displayName: "GPT-4o mini" }],
					createdAt: "x",
					updatedAt: "x",
				},
			],
		};
		const superseded: ProjectBenchmark = {
			...benchmark,
			_id: "b0",
			approvedModel: {
				modelId: "old/model",
				tier: "budget",
				acceptedAt: "2026-01-05T00:00:00.000Z",
				supersededAt: "2026-01-06T00:00:00.000Z",
			},
		};
		const view = buildProjectCardView(project, [superseded, approved]);
		expect(view.approvedModel).toBe("GPT-4o mini");
		expect(view.driftWatchOn).toBe(true);
		expect(view.watchCount).toBe(1);
		expect(view.status).toEqual({ label: "Watching", tone: "success" });
	});

	it("falls back to the model id's last segment without a display name", () => {
		const approved: ProjectBenchmark = {
			...benchmark,
			approvedModel: { modelId: "z-ai/glm-5.3", tier: "balanced", acceptedAt: "2026-01-04T00:00:00.000Z" },
		};
		expect(buildProjectCardView(project, [approved]).approvedModel).toBe("glm-5.3");
	});

	it("waits on approval when a recommendation is proposed", () => {
		const proposed: ProjectBenchmark = {
			...benchmark,
			status: "completed",
			recommendation: { modelId: "m1", tier: "balanced", status: "proposed", proposedAt: "x", proposedBy: "u1" },
		};
		expect(buildProjectCardView(project, [proposed]).status).toEqual({ label: "Awaiting approval", tone: "warning" });
	});

	it("leaves decisions made without a benchmark out of the benchmark count", () => {
		const decision: ProjectBenchmark = { ...benchmark, _id: "d1", kind: "decision" };
		expect(buildProjectCardView(project, [benchmark, decision]).benchmarkCount).toBe(1);
	});

	it("says archived first, and names the owner before the creator", () => {
		const view = buildProjectCardView(
			{
				...project,
				status: "archived",
				owner: { name: "Ana", email: "ana@example.com" },
				creator: { name: "Bo", email: null },
			},
			[],
			{ ...quickCompares, running: 1 },
		);
		expect(view.status.label).toBe("Archived");
		expect(view.hint).toBeNull();
		expect(view.ownerLabel).toBe("Ana");
	});
});
