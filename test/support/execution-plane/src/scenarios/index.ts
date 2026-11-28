import type { ScenarioRunner } from "./types";
import { successFast } from "./success-fast";
import { successRealistic } from "./success-realistic";
import { successSlow } from "./success-slow";
import { failRun } from "./fail-run";
import { cancelWhileRunning } from "./cancel-while-running";

const REGISTRY: Record<string, ScenarioRunner> = {
  "success-realistic": successRealistic,
  "success-fast": successFast,
  "success-slow": successSlow,
  "fail-run": failRun,
  "cancel-while-running": cancelWhileRunning,
};

export function getScenario(name: string): ScenarioRunner | undefined {
  return REGISTRY[name];
}

export function listScenarios(): string[] {
  return Object.keys(REGISTRY);
}

export type { ScenarioRunner, ScenarioContext, Clock } from "./types";
export { realClock } from "./types";
