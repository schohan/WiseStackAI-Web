import { ObjectId, type Db } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRepository } from "./evaluation.repository";
import { EvaluationService } from "./evaluation.service";
import type { EvaluationDocument } from "./evaluation.schema";

const orgId = new ObjectId();
const teamId = new ObjectId();
const workspaceId = new ObjectId();
const actorId = new ObjectId();
const currentModelId = new ObjectId();
const historicalModelId = new ObjectId();
const datasetId = new ObjectId();
const date = new Date();

const definition: EvaluationDocument = {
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

const run: EvaluationDocument = {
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
    continuousEvaluation: { enabled: true, trigger: "weekly" },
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

describe("copying an evaluation", () => {
  it("creates a draft from the chosen run without copying execution or monitoring state", async () => {
    const { db } = fixture();
    const service = new EvaluationService(db, orgId);
    const draft = await service.copyEvaluation(definition._id, workspaceId, teamId, run._id, {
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
      copiedFrom: { evaluationId: definition._id.toString(), runId: run._id.toString(), runNumber: 1 },
    });
    expect(draft.progress).toBeUndefined();
    expect(draft.completedAt).toBeUndefined();
    expect(draft.definitionId).toBeUndefined();
    expect(draft.options?.continuousEvaluation).toBeUndefined();
  });

  it("copies the current setup from the overview", async () => {
    const { db } = fixture();
    const draft = await new EvaluationRepository(db, orgId).createCopyDraft(definition, definition, {
      evaluationId: definition._id.toString(),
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
    const service = new EvaluationService(db, orgId);
    const context = { actorId, headers: new Headers() };
    await expect(service.copyEvaluation(definition._id, new ObjectId(), teamId, undefined, context)).rejects.toThrow();
    await expect(service.copyEvaluation(definition._id, workspaceId, new ObjectId(), undefined, context)).rejects.toThrow();
    await expect(service.copyEvaluation(definition._id, workspaceId, teamId, new ObjectId(), context)).rejects.toThrow();
    expect(insertOne).not.toHaveBeenCalled();
  });
});
