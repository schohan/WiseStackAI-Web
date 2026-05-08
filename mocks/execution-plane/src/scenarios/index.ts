import type { ScenarioRunner } from "./types";
import { successFast } from "./success-fast";

/**
 * Scenario registry. Phase 0 ships only `success-fast`; Phase 1 will add
 * `success-slow`, `cancel-while-running`, `fail-invalid-payload`. Phase 2
 * adds the trace-rich set; Phase 3 adds trend scenarios.
 */
const REGISTRY: Record<string, ScenarioRunner> = {
  "success-fast": successFast,
};

export function getScenario(name: string): ScenarioRunner | undefined {
  return REGISTRY[name];
}

export function listScenarios(): string[] {
  return Object.keys(REGISTRY);
}

export type { ScenarioRunner, ScenarioContext, Clock } from "./types";
export { realClock } from "./types";
