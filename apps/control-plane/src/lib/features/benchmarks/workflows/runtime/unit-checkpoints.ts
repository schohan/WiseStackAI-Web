/**
 * Per-unit progress of a queued benchmark job, so a retried or resumed job skips units that
 * already finished. Kept per queued job and deleted when that job ends.
 */
import type { Db, ObjectId } from "mongodb";
import type { BenchmarkTraceEvent } from "../runs/benchmark.schema";
import type { BenchmarkResultRow } from "./result-rows";

export const BENCHMARK_UNIT_CHECKPOINTS_COLLECTION = "benchmarkUnitCheckpoints";

export type UnitState = "running" | "succeeded" | "failed_permanent";

export interface UnitCheckpointDocument {
  _id: ObjectId;
  jobId: ObjectId;
  /** `sampleIndex:modelId:runIndex`. */
  unitKey: string;
  state: UnitState;
  attempts: number;
  row?: BenchmarkResultRow;
  trace?: BenchmarkTraceEvent[];
  error?: string;
  updatedAt: Date;
}

export function unitKey(sampleIndex: number, modelId: string, runIndex: number): string {
  return `${sampleIndex}:${modelId}:${runIndex}`;
}

/** What the runtime needs from checkpoint storage. */
export interface UnitCheckpointStore {
  list(): Promise<UnitCheckpointDocument[]>;
  /** Count an attempt at a unit, returning the attempts so far including this one. */
  beginAttempt(unitKey: string): Promise<number>;
  succeed(unitKey: string, row: BenchmarkResultRow, trace: BenchmarkTraceEvent[]): Promise<void>;
  fail(unitKey: string, error: string): Promise<void>;
}

export class UnitCheckpointRepository implements UnitCheckpointStore {
  constructor(
    private readonly db: Db,
    private readonly jobId: ObjectId,
  ) {}

  private get collection() {
    return this.db.collection<UnitCheckpointDocument>(BENCHMARK_UNIT_CHECKPOINTS_COLLECTION);
  }

  static async deleteForJob(db: Db, jobId: ObjectId): Promise<void> {
    await db.collection(BENCHMARK_UNIT_CHECKPOINTS_COLLECTION).deleteMany({ jobId });
  }

  list(): Promise<UnitCheckpointDocument[]> {
    return this.collection.find({ jobId: this.jobId }).toArray();
  }

  async beginAttempt(key: string): Promise<number> {
    const doc = await this.collection.findOneAndUpdate(
      { jobId: this.jobId, unitKey: key },
      { $inc: { attempts: 1 }, $set: { state: "running", updatedAt: new Date() } },
      { upsert: true, returnDocument: "after" },
    );
    return doc?.attempts ?? 1;
  }

  async succeed(key: string, row: BenchmarkResultRow, trace: BenchmarkTraceEvent[]): Promise<void> {
    await this.collection.updateOne(
      { jobId: this.jobId, unitKey: key },
      { $set: { state: "succeeded", row, trace, updatedAt: new Date() } },
    );
  }

  async fail(key: string, error: string): Promise<void> {
    await this.collection.updateOne(
      { jobId: this.jobId, unitKey: key },
      { $set: { state: "failed_permanent", error, updatedAt: new Date() } },
    );
  }
}

/** In memory, for tests and for runs nothing needs to resume. */
export class MemoryUnitCheckpoints implements UnitCheckpointStore {
  readonly docs = new Map<string, UnitCheckpointDocument>();

  async list(): Promise<UnitCheckpointDocument[]> {
    return [...this.docs.values()];
  }

  async beginAttempt(key: string): Promise<number> {
    const doc = this.docs.get(key);
    const attempts = (doc?.attempts ?? 0) + 1;
    this.docs.set(key, { ...(doc ?? ({ unitKey: key } as UnitCheckpointDocument)), state: "running", attempts, updatedAt: new Date() });
    return attempts;
  }

  async succeed(key: string, row: BenchmarkResultRow, trace: BenchmarkTraceEvent[]): Promise<void> {
    this.docs.set(key, { ...this.docs.get(key)!, state: "succeeded", row, trace });
  }

  async fail(key: string, error: string): Promise<void> {
    this.docs.set(key, { ...this.docs.get(key)!, state: "failed_permanent", error });
  }
}
