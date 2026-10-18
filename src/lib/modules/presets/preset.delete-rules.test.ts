import { describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { PresetService } from "./preset.service";
import { WorkspaceDeleteBlockedError, PRESETS_COLLECTION } from "./preset.schema";
import { EVALUATIONS_COLLECTION } from "../../features/evaluations/workflows/runs/evaluation.schema";

interface FakeState {
	preset: Record<string, unknown> | null;
	running: Record<string, unknown>[];
	queued: Record<string, unknown>[];
	monitoring: Record<string, unknown>[];
	deleted: boolean;
}

/**
 * Minimal in-memory Db stub covering only the calls deletePreset makes:
 * preset findById/delete, evaluation findByPreset (by status), and audit insert.
 */
function makeFakeDb(state: FakeState): Db {
	const cursor = (rows: Record<string, unknown>[]) => ({
		sort: () => ({ toArray: async () => rows }),
		toArray: async () => rows,
	});

	return {
		collection(name: string) {
			if (name === PRESETS_COLLECTION) {
				return {
					findOne: async () => state.preset,
					deleteOne: async () => {
						const had = state.preset !== null;
						state.deleted = had;
						return { deletedCount: had ? 1 : 0 };
					},
				};
			}
			if (name === EVALUATIONS_COLLECTION) {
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
			// auditLogs and any other collection
			return {
				insertOne: async () => ({ insertedId: new ObjectId() }),
				find: () => cursor([]),
			};
		},
	} as unknown as Db;
}

const orgId = new ObjectId();
const presetId = new ObjectId();
const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };

function activePreset(extra: Record<string, unknown> = {}) {
	return {
		_id: presetId,
		organizationId: orgId,
		teamId: null,
		presetKind: "workspace",
		name: "Test workspace",
		requirements: { taskType: "chat" },
		visibility: "team",
		createdBy: actorId,
		createdAt: new Date(),
		updatedAt: new Date(),
		...extra,
	};
}

describe("PresetService.deletePreset deletion rules", () => {
	it("blocks deletion when drift monitoring is enabled on an evaluation", async () => {
		const state: FakeState = {
			preset: activePreset(),
			running: [],
			queued: [],
			monitoring: [{ _id: new ObjectId() }],
			deleted: false,
		};
		const service = new PresetService(makeFakeDb(state), orgId);
		await expect(service.deletePreset(presetId, ctx)).rejects.toBeInstanceOf(
			WorkspaceDeleteBlockedError,
		);
		await service.deletePreset(presetId, ctx).catch((err) => {
			expect((err as WorkspaceDeleteBlockedError).reason).toBe("monitoring_enabled");
		});
		expect(state.deleted).toBe(false);
	});

	it("blocks deletion when a running evaluation exists", async () => {
		const state: FakeState = {
			preset: activePreset(),
			running: [{ _id: new ObjectId(), status: "running" }],
			queued: [],
			monitoring: [],
			deleted: false,
		};
		const service = new PresetService(makeFakeDb(state), orgId);
		await expect(service.deletePreset(presetId, ctx)).rejects.toMatchObject({
			reason: "active_evaluations",
		});
		expect(state.deleted).toBe(false);
	});

	it("blocks deletion when a queued evaluation exists", async () => {
		const state: FakeState = {
			preset: activePreset(),
			running: [],
			queued: [{ _id: new ObjectId(), status: "queued" }],
			monitoring: [],
			deleted: false,
		};
		const service = new PresetService(makeFakeDb(state), orgId);
		await expect(service.deletePreset(presetId, ctx)).rejects.toMatchObject({
			reason: "active_evaluations",
		});
		expect(state.deleted).toBe(false);
	});

	it("deletes when there is no monitoring or active evaluations", async () => {
		const state: FakeState = {
			preset: activePreset(),
			running: [],
			queued: [],
			monitoring: [],
			deleted: false,
		};
		const service = new PresetService(makeFakeDb(state), orgId);
		await expect(service.deletePreset(presetId, ctx)).resolves.toBeUndefined();
		expect(state.deleted).toBe(true);
	});
});
