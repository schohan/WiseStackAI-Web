import { ObjectId, type Db } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { BenchmarkRepository } from "./benchmark.repository";
import { BenchmarkService } from "./benchmark.service";
import type { BenchmarkDocument } from "./benchmark.schema";

const orgId = new ObjectId();
const teamId = new ObjectId();
const workspaceId = new ObjectId();
const actorId = new ObjectId();
const currentModelId = new ObjectId();
const historicalModelId = new ObjectId();
const datasetId = new ObjectId();
const date = new Date();

const definition: BenchmarkDocument = {
  _id: new ObjectId(),
  organizationId: orgId,
  teamId,
  presetId: workspaceId,
  kind: "definition",
  status: "active",
  name: "Support QA",
  modelIds: [currentModelId],
  datasetId,
  datasetVersion: 4,
  defaultConfig: { metrics: ["accuracy"], runsPerSample: 1 },
  createdBy: actorId,
  createdAt: date,
  updatedAt: date,
};

const run: BenchmarkDocument = {
  ...definition,
  _id: new ObjectId(),
  definitionId: definition._id,
  kind: "run",
  status: "completed",
  datasetVersion: 2,
  modelIds: [historicalModelId],
  config: { metrics: ["faithfulness"], runsPerSample: 3, seed: 42 },
  progress: { completed: 3, total: 3 },
  completedAt: date,
  options: {
    enableConfidenceScoring: true,
    trackLatencyBreakdown: true,
    storeRawOutputs: true,
    continuousBenchmark: { enabled: true, trigger: "weekly" },
  },
};

function fixture() {
  const insertOne = vi.fn().mockResolvedValue({ insertedId: new ObjectId() });
  const db = {
    collection: vi.fn().mockReturnValue({
      findOne: vi.fn().mockResolvedValue(definition),
      find: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([run]) }),
      }),
      insertOne,
    }),
  } as unknown as Db;
  return { db, insertOne };
}

describe("copying a benchmark", () => {
  it("creates a draft from the chosen run without copying execution or monitoring state", async () => {
    const { db } = fixture();
    const service = new BenchmarkService(db, orgId);
    const draft = await service.copyBenchmark(definition._id, workspaceId, teamId, run._id, {
      actorId,
      headers: new Headers(),
    });

    expect(draft._id).not.toEqual(run._id);
    expect(draft).toMatchObject({
      name: "Support QA (copy)",
      kind: "definition",
      status: "draft",
      datasetId,
      datasetVersion: 2,
      modelIds: [historicalModelId],
      defaultConfig: run.config,
      copiedFrom: { benchmarkId: definition._id.toString(), runId: run._id.toString(), runNumber: 1 },
    });
    expect(draft.progress).toBeUndefined();
    expect(draft.completedAt).toBeUndefined();
    expect(draft.definitionId).toBeUndefined();
    expect(draft.options?.continuousBenchmark).toBeUndefined();
  });

  it("copies the current setup from the overview", async () => {
    const { db } = fixture();
    const draft = await new BenchmarkRepository(db, orgId).createCopyDraft(definition, definition, {
      benchmarkId: definition._id.toString(),
      name: definition.name,
    }, actorId);
    expect(draft).toMatchObject({
      datasetVersion: 4,
      modelIds: [currentModelId],
      defaultConfig: definition.defaultConfig,
    });
  });

  it("rejects copies from another workspace or team and runs outside the definition", async () => {
    const { db, insertOne } = fixture();
    const service = new BenchmarkService(db, orgId);
    const context = { actorId, headers: new Headers() };
    await expect(service.copyBenchmark(definition._id, new ObjectId(), teamId, undefined, context)).rejects.toThrow();
    await expect(service.copyBenchmark(definition._id, workspaceId, new ObjectId(), undefined, context)).rejects.toThrow();
    await expect(service.copyBenchmark(definition._id, workspaceId, teamId, new ObjectId(), context)).rejects.toThrow();
    expect(insertOne).not.toHaveBeenCalled();
  });
});
