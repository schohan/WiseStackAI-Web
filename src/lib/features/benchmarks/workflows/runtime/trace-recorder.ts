/**
 * Trace events for one benchmark run, kept in memory and saved with its results.
 * Model calls are recorded as `state_update` and retries as `error`, the kinds the trace store keeps.
 */
import type { BenchmarkTraceEvent } from "../runs/benchmark.schema";

export type TraceEventType = BenchmarkTraceEvent["event_type"];

export class TraceRecorder {
  private readonly buffer: BenchmarkTraceEvent[] = [];

  constructor(private readonly runId: string) {}

  get events(): BenchmarkTraceEvent[] {
    return [...this.buffer];
  }

  record(input: {
    eventType: TraceEventType;
    payload?: Record<string, unknown>;
    stepId?: string;
    parentStepId?: string;
  }): void {
    this.buffer.push({
      run_id: this.runId,
      event_type: input.eventType,
      timestamp: new Date().toISOString(),
      ...(input.stepId ? { step_id: input.stepId } : {}),
      ...(input.parentStepId ? { parent_step_id: input.parentStepId } : {}),
      ...(input.payload ? { payload: input.payload } : {}),
    });
  }
}
