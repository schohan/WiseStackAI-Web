import type { EvalSubmitPayload } from "../result-generator";
import type { JobRegistry } from "../job-registry";
import type { Logger } from "../logger";

export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
      const onAbort = () => {
        cleanup();
        reject(new DOMException("Aborted", "AbortError"));
      };
      const cleanup = () => {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", onAbort);
      };
      if (signal?.aborted) {
        cleanup();
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
    }),
};

export interface ScenarioContext {
  payload: EvalSubmitPayload;
  registry: JobRegistry;
  abortSignal: AbortSignal;
  clock: Clock;
  logger: Logger;
}

export type ScenarioRunner = (ctx: ScenarioContext) => Promise<void>;
