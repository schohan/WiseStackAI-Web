import type { ServerResponse } from "node:http";
import type { JobRegistry } from "./job-registry";
import type { SynthesisJobRegistry } from "./synthesis-job-registry";
import type { TrialJobRegistry } from "./quick-compare-job-registry";

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function evalSummary(entry: ReturnType<JobRegistry["get"]>): Record<string, unknown> | null {
  if (!entry) return null;
  const orgId = entry.payload?.agent_config?.organization_id;
  return {
    job_id: entry.runId,
    status: entry.status,
    progress: entry.progress,
    message: entry.message,
    scenario_name: entry.scenarioName,
    organization_id: orgId,
    started_at: new Date(entry.startedAt).toISOString(),
    completed_at: entry.completedAt ? new Date(entry.completedAt).toISOString() : null,
    error_message: entry.errorMessage ?? null,
    trace_event_count: 0,
    has_results: entry.results != null,
    result_count: entry.results?.results.length ?? 0,
  };
}

function synthesisSummary(entry: ReturnType<SynthesisJobRegistry["get"]>): Record<string, unknown> | null {
  if (!entry) return null;
  return {
    job_id: entry.jobId,
    status: entry.status,
    progress: entry.progress,
    message: entry.message,
    organization_id: entry.request?.organization_id,
    mode: entry.request?.mode,
    started_at: new Date(entry.startedAt).toISOString(),
    completed_at: entry.completedAt ? new Date(entry.completedAt).toISOString() : null,
    error_message: entry.errorMessage ?? null,
    draft_sample_count: entry.draftSamples?.length ?? 0,
  };
}

function trialSummary(entry: ReturnType<TrialJobRegistry["get"]>): Record<string, unknown> | null {
  if (!entry) return null;
  return {
    job_id: entry.jobId,
    status: entry.status,
    progress: entry.progress,
    message: entry.message,
    organization_id: entry.request?.organization_id,
    scenario_name: entry.scenarioName,
    started_at: new Date(entry.startedAt).toISOString(),
    completed_at: entry.completedAt ? new Date(entry.completedAt).toISOString() : null,
    error_message: entry.errorMessage ?? null,
    model_count: entry.request?.models.length ?? 0,
    has_results: entry.outputs != null,
    result_count: entry.outputs?.length ?? 0,
  };
}

export function dispatchAdmin(
  res: ServerResponse,
  path: string,
  method: string,
  registry: JobRegistry,
  synthesisRegistry: SynthesisJobRegistry,
  trialRegistry: TrialJobRegistry,
): boolean {
  if (method !== "GET") return false;

  if (path === "/admin/overview") {
    const evalJobs = registry.listAll();
    const synthesisJobs = synthesisRegistry.listAll();
    const trialJobs = trialRegistry.listAll();
    const activeEval = evalJobs.filter((j) => j.status === "queued" || j.status === "running").length;
    const activeSynthesis = synthesisJobs.filter(
      (j) => j.status === "queued" || j.status === "parsing" || j.status === "generating",
    ).length;
    const activeTrials = trialJobs.filter((j) => j.status === "queued" || j.status === "running").length;
    send(res, 200, {
      eval_jobs_total: evalJobs.length,
      eval_jobs_active: activeEval,
      synthesis_jobs_total: synthesisJobs.length,
      synthesis_jobs_active: activeSynthesis,
      trial_jobs_total: trialJobs.length,
      trial_jobs_active: activeTrials,
      scenarios: [...new Set(evalJobs.map((j) => j.scenarioName))].sort(),
    });
    return true;
  }

  if (path === "/admin/jobs/evals") {
    const jobs = registry.listAll().map((entry) => evalSummary(entry)!);
    send(res, 200, { jobs, total: jobs.length });
    return true;
  }

  const evalDetailMatch = path.match(/^\/admin\/jobs\/evals\/([^/]+)$/);
  if (evalDetailMatch) {
    const jobId = decodeURIComponent(evalDetailMatch[1]);
    const entry = registry.get(jobId);
    if (!entry) {
      send(res, 404, { job_id: jobId, error: "not_found" });
      return true;
    }
    const detail = evalSummary(entry)!;
    detail.payload = entry.payload ?? null;
    if (entry.results) {
      detail.summary = entry.results.summary;
      detail.results_preview = entry.results.results.slice(0, 5);
      detail.results_total = entry.results.results.length;
    }
    send(res, 200, detail);
    return true;
  }

  if (path === "/admin/jobs/synthesis") {
    const jobs = synthesisRegistry.listAll().map((entry) => synthesisSummary(entry)!);
    send(res, 200, { jobs, total: jobs.length });
    return true;
  }

  const synthesisDetailMatch = path.match(/^\/admin\/jobs\/synthesis\/([^/]+)$/);
  if (synthesisDetailMatch) {
    const jobId = decodeURIComponent(synthesisDetailMatch[1]);
    const entry = synthesisRegistry.get(jobId);
    if (!entry) {
      send(res, 404, { job_id: jobId, error: "not_found" });
      return true;
    }
    const detail = synthesisSummary(entry)!;
    detail.payload = entry.request ?? null;
    if (entry.draftSamples) {
      detail.draft_samples_preview = entry.draftSamples.slice(0, 5);
      detail.draft_samples_total = entry.draftSamples.length;
    }
    send(res, 200, detail);
    return true;
  }

  if (path === "/admin/jobs/quick-compare" || path === "/admin/jobs/trials") {
    const jobs = trialRegistry.listAll().map((entry) => trialSummary(entry)!);
    send(res, 200, { jobs, total: jobs.length });
    return true;
  }

  const trialDetailMatch = path.match(/^\/admin\/jobs\/(?:quick-compare|trials)\/([^/]+)$/);
  if (trialDetailMatch) {
    const jobId = decodeURIComponent(trialDetailMatch[1]);
    const entry = trialRegistry.get(jobId);
    if (!entry) {
      send(res, 404, { job_id: jobId, error: "not_found" });
      return true;
    }
    const detail = trialSummary(entry)!;
    detail.payload = entry.request ?? null;
    if (entry.outputs) {
      detail.outputs_preview = entry.outputs.slice(0, 5);
      detail.outputs_total = entry.outputs.length;
    }
    send(res, 200, detail);
    return true;
  }

  return false;
}
