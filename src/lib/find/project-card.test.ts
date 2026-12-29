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
		expect(view.next).toEqual({ label: "Compare models", tone: "neutral", href: "/app/projects/p1/compare/new" });
		expect(view.facts).toEqual([]);
		expect(view.attention).toEqual([]);
		expect(view.approvedModel).toBeNull();
		expect(view.lastActivityAt).toBe(project.updatedAt);
	});

	it("asks for a model choice once a comparison has finished without one", () => {
		const view = buildProjectCardView(project, [], quickCompares);
		expect(view.status.label).toBe("In progress");
		expect(view.next).toEqual({ label: "Choose a model", tone: "warning", href: "/app/projects/p1" });
		expect(view.facts).toEqual(["2 comparisons"]);
		expect(view.lastActivityAt).toBe(quickCompares.lastUpdatedAt);
	});

	it("suggests nothing once a model is chosen, and never for a benchmark-only project", () => {
		expect(buildProjectCardView(project, [], { ...quickCompares, withChoice: 1 }).next).toBeNull();
		expect(buildProjectCardView(project, [{ ...benchmark, status: "active" }]).next).toBeNull();
	});

	it("shows running work from Quick Compares and benchmark runs", () => {
		const running: ProjectBenchmark = {
			...benchmark,
			status: "active",
			runs: [{ _id: "r1", status: "running", createdAt: "x", updatedAt: "x" }],
		};
		const view = buildProjectCardView(project, [running], { ...quickCompares, running: 1, withChoice: 1 });
		expect(view.runningCount).toBe(2);
		expect(view.status).toEqual({ label: "Running", tone: "info" });
		expect(view.next).toMatchObject({ label: "2 running now", tone: "info" });
	});

	it("names the current approved model and counts its watch with the model choice watches", () => {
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
		const view = buildProjectCardView(project, [superseded, approved], null, { watching: 2, answerChanges: 0, newModels: 0 });
		expect(view.approvedModel).toBe("GPT-4o mini");
		expect(view.driftWatchOn).toBe(true);
		expect(view.watchCount).toBe(3);
		expect(view.facts).toEqual(["3 watched", "2 dataset tests"]);
		expect(view.status).toEqual({ label: "Watching", tone: "success" });
	});

	it("falls back to the model id's last segment without a display name", () => {
		const approved: ProjectBenchmark = {
			...benchmark,
			approvedModel: { modelId: "z-ai/glm-5.3", tier: "balanced", acceptedAt: "2026-01-04T00:00:00.000Z" },
		};
		expect(buildProjectCardView(project, [approved]).approvedModel).toBe("glm-5.3");
	});

	it("lists what waits, most urgent first, and makes the first one the next step", () => {
		const proposed: ProjectBenchmark = {
			...benchmark,
			status: "completed",
			recommendation: { modelId: "m1", tier: "balanced", status: "proposed", proposedAt: "x", proposedBy: "u1" },
		};
		const sentBack: ProjectBenchmark = {
			...proposed,
			_id: "d1",
			kind: "decision",
			recommendation: { ...proposed.recommendation!, status: "changes_requested" },
		};
		const failed: ProjectBenchmark = { ...benchmark, _id: "b2", runs: [{ _id: "r2", status: "failed", createdAt: "x", updatedAt: "x" }] };
		const view = buildProjectCardView(project, [proposed, sentBack, failed], quickCompares, { watching: 1, answerChanges: 2, newModels: 1 });
		expect(view.attention.map((item) => [item.label, item.tone, item.href])).toEqual([
			["Changes requested", "danger", "/app/projects/p1?show=awaiting"],
			["1 awaiting approval", "warning", "/app/projects/p1?show=awaiting"],
			["2 answer changes to review", "warning", "/app/projects/p1/watches"],
			["Dataset test failed", "danger", "/app/projects/p1?show=tests"],
			["Choose a model", "warning", "/app/projects/p1"],
			["1 new model to compare", "info", "/app/projects/p1/watches"],
			["Finish the dataset test setup", "info", "/app/projects/p1?show=tests"],
		]);
		expect(view.next?.label).toBe("Changes requested");
	});

	it("counts open benchmarks only: no approvals without a benchmark, no loose runs", () => {
		const decision: ProjectBenchmark = { ...benchmark, _id: "d1", kind: "decision" };
		const run: ProjectBenchmark = { ...benchmark, _id: "r1", kind: "run" };
		expect(buildProjectCardView(project, [benchmark, decision, run]).benchmarkCount).toBe(1);
	});

	it("says archived first, asks nothing of it, and names the owner before the creator", () => {
		const view = buildProjectCardView(
			{
				...project,
				status: "archived",
				owner: { name: "Ana", email: "ana@example.com" },
				creator: { name: "Bo", email: null },
			},
			[],
			{ ...quickCompares, running: 1 },
			{ watching: 1, answerChanges: 1, newModels: 0 },
		);
		expect(view.status.label).toBe("Archived");
		expect(view.next).toBeNull();
		expect(view.attention).toEqual([]);
		expect(view.ownerLabel).toBe("Ana");
	});
});
