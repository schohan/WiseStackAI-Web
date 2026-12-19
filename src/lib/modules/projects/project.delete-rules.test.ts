import { describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { ProjectService } from "./project.service";
import { ProjectDeleteBlockedError, PROJECTS_COLLECTION } from "./project.schema";
import { DRIFT_PROMPT_WATCHES_COLLECTION } from "../../features/drift/workflows/prompt-check/prompt-watch.schema";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema";

interface FakeState {
	project: Record<string, unknown> | null;
	running: Record<string, unknown>[];
	queued: Record<string, unknown>[];
	monitoring: Record<string, unknown>[];
	choiceWatches?: Record<string, unknown>[];
	deleted: boolean;
}

/**
 * Minimal in-memory Db stub covering only the calls deleteProject makes:
 * project findById/delete, benchmark findByProject (by status), and audit insert.
 */
function makeFakeDb(state: FakeState): Db {
	const cursor = (rows: Record<string, unknown>[]) => ({
		sort: () => ({ toArray: async () => rows }),
		toArray: async () => rows,
	});

	return {
		collection(name: string) {
			if (name === PROJECTS_COLLECTION) {
				return {
					findOne: async () => state.project,
					deleteOne: async () => {
						const had = state.project !== null;
						state.deleted = had;
						return { deletedCount: had ? 1 : 0 };
					},
				};
			}
			if (name === BENCHMARKS_COLLECTION) {
				return {
					find: (filter: Record<string, unknown>) => {
						if (filter["driftWatch.enabled"] === true) {
							return cursor(state.monitoring);
						}
						if (filter.status === "running") return cursor(state.running);
						return cursor(state.queued);
					},
				};
			}
			if (name === DRIFT_PROMPT_WATCHES_COLLECTION) return { find: () => cursor(state.choiceWatches ?? []) };
			// auditLogs and any other collection
			return {
				insertOne: async () => ({ insertedId: new ObjectId() }),
				find: () => cursor([]),
			};
		},
	} as unknown as Db;
}

const orgId = new ObjectId();
const projectId = new ObjectId();
const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };

function activeProject(extra: Record<string, unknown> = {}) {
	return {
		_id: projectId,
		organizationId: orgId,
		teamId: null,
		name: "Test project",
		requirements: { taskType: "chat" },
		visibility: "team",
		createdBy: actorId,
		createdAt: new Date(),
		updatedAt: new Date(),
		...extra,
	};
}

describe("ProjectService.deleteProject deletion rules", () => {
	it("blocks deletion when drift monitoring is enabled on a benchmark", async () => {
		const state: FakeState = {
			project: activeProject(),
			running: [],
			queued: [],
			monitoring: [{ _id: new ObjectId() }],
			deleted: false,
		};
		const service = new ProjectService(makeFakeDb(state), orgId);
		await expect(service.deleteProject(projectId, ctx)).rejects.toBeInstanceOf(
			ProjectDeleteBlockedError,
		);
		await service.deleteProject(projectId, ctx).catch((err) => {
			expect((err as ProjectDeleteBlockedError).reason).toBe("monitoring_enabled");
		});
		expect(state.deleted).toBe(false);
	});

	it("blocks deletion while a model choice is watched", async () => {
		for (const watch of [{ enabled: true }, { enabled: false, newModels: { enabled: true } }]) {
			const state: FakeState = { project: activeProject(), running: [], queued: [], monitoring: [], choiceWatches: [watch], deleted: false };
			await expect(new ProjectService(makeFakeDb(state), orgId).deleteProject(projectId, ctx)).rejects.toMatchObject({ reason: "monitoring_enabled" });
			expect(state.deleted).toBe(false);
		}
	});

	it("blocks deletion when a running benchmark exists", async () => {
		const state: FakeState = {
			project: activeProject(),
			running: [{ _id: new ObjectId(), status: "running" }],
			queued: [],
			monitoring: [],
			deleted: false,
		};
		const service = new ProjectService(makeFakeDb(state), orgId);
		await expect(service.deleteProject(projectId, ctx)).rejects.toMatchObject({
			reason: "active_benchmarks",
		});
		expect(state.deleted).toBe(false);
	});

	it("blocks deletion when a queued benchmark exists", async () => {
		const state: FakeState = {
			project: activeProject(),
			running: [],
			queued: [{ _id: new ObjectId(), status: "queued" }],
			monitoring: [],
			deleted: false,
		};
		const service = new ProjectService(makeFakeDb(state), orgId);
		await expect(service.deleteProject(projectId, ctx)).rejects.toMatchObject({
			reason: "active_benchmarks",
		});
		expect(state.deleted).toBe(false);
	});

	it("deletes when there is no monitoring or active benchmarks", async () => {
		const state: FakeState = {
			project: activeProject(),
			running: [],
			queued: [],
			monitoring: [],
			deleted: false,
		};
		const service = new ProjectService(makeFakeDb(state), orgId);
		await expect(service.deleteProject(projectId, ctx)).resolves.toBeUndefined();
		expect(state.deleted).toBe(true);
	});
});
