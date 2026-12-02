/**
 * Catalog and request builder for the execution-plane admin console.
 * The route coverage test compares the catalog with FastAPI’s generated OpenAPI schema.
 */

export class ExecutionPlaneConsoleError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "ExecutionPlaneConsoleError";
  }
}

export type ConsoleMethod = "GET" | "HEAD" | "POST";

export type ConsoleGroup = "Health" | "Evals" | "Synthesis" | "Quick Compare" | "Admin";

export const CONSOLE_GROUPS: ConsoleGroup[] = [
  "Health",
  "Evals",
  "Synthesis",
  "Quick Compare",
  "Admin",
];

export interface ConsoleProject {
  id: string;
  label: string;
  hint: string;
  build: () => Record<string, unknown>;
}

export interface ConsoleStatusNote {
  status: number;
  meaning: string;
}

export interface ConsoleOperation {
  id: string;
  group: ConsoleGroup;
  target?: "Python" | "Node mock";
  method: ConsoleMethod;
  pathTemplate: string;
  summary: string;
  /** How an admin should read the call. */
  detail: string;
  auth: "none" | "bearer";
  pathParams: { name: string; label: string; hint: string }[];
  bodyKind: "none" | "json";
  projects: ConsoleProject[];
  /** HTTP statuses that mean the call itself succeeded. */
  successStatuses: number[];
  responses: ConsoleStatusNote[];
  /** Job-status strings this resource uses, when the route is about a job. */
  jobStatuses: string[];
  /** Status values that mean polling can stop. */
  terminalStatuses: string[];
  /** Other operations that use the same job id. */
  followUpIds: string[];
}

export interface PreparedInvoke {
  operationId: string;
  method: ConsoleMethod;
  path: string;
  body?: Record<string, unknown>;
}

export interface ConsoleFlow {
  id: string;
  title: string;
  summary: string;
  steps: { operationId: string; projectId?: string; label: string }[];
}

const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;
const MAX_BODY_CHARS = 256_000;
const HISTORY_CHARS = 80_000;

export function mintJobId(prefix: string): string {
  const entropy = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${entropy}`;
}

function evalBody(scenario: string | null): Record<string, unknown> {
  const body: Record<string, unknown> = {
    run_id: mintJobId("eval"),
    dataset: {
      samples: [{ input: "What is 2+2?", expected_output: "4" }],
    },
    agent_config: {
      organization_id: "org_console",
      model_id: "model_a",
      provider_id: "openai",
    },
    model_ids: ["model_a"],
    runs_per_sample: 1,
    models: [{ model_id: "model_a", display_name: "Model A", provider_id: "openai" }],
  };
  body.eval_config = scenario
    ? { metrics: ["accuracy"], metadata: { mock_scenario: scenario } }
    : { metrics: ["accuracy"], matching_mode: "flexible" };
  return body;
}

function synthesisContexts(): Record<string, unknown> {
  return {
    job_id: mintJobId("syn"),
    organization_id: "org_console",
    mode: "from_contexts",
    provider: "deepeval",
    contexts: [
      ["Water freezes at 0 degrees Celsius.", "The chemical formula for water is H2O."],
    ],
    options: { max_goldens_per_context: 2, include_expected_output: true },
  };
}

function synthesisDocuments(): Record<string, unknown> {
  return {
    job_id: mintJobId("syn"),
    organization_id: "org_console",
    mode: "from_documents",
    provider: "deepeval",
    documents: [
      {
        document_id: "doc_1",
        original_name: "notes.txt",
        mime_type: "text/plain",
        download_url: "https://example.com/notes.txt",
      },
    ],
    options: { max_goldens_per_context: 2, include_expected_output: true },
  };
}

function quickCompareBody(scenario: string | null): Record<string, unknown> {
  const body: Record<string, unknown> = {
    job_id: mintJobId("mm"),
    organization_id: "org_console",
    prompt: "Explain gravity in one sentence.",
    models: [
      { inference_id: "acme/alpha", display_name: "Alpha", provider_slug: "acme" },
      { inference_id: "acme/beta", display_name: "Beta", provider_slug: "acme" },
    ],
  };
  if (scenario) body.metadata = { mock_scenario: scenario };
  return body;
}

const EVAL_JOB_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];
const SYNTH_JOB_STATUSES = ["queued", "parsing", "generating", "ready_for_review", "failed", "cancelled"];
const QUICK_COMPARE_JOB_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];

const EVAL_FOLLOW = ["evals-status", "evals-results", "evals-trace", "evals-cancel", "admin-eval"];
const SYNTH_FOLLOW = ["synthesis-status", "synthesis-results", "synthesis-cancel", "admin-synthesis"];
const QUICK_COMPARE_FOLLOW = ["matcher-status", "matcher-results", "matcher-cancel", "admin-matcher"];

const PRIMARY_OPERATIONS: ConsoleOperation[] = [
  {
    id: "healthz",
    group: "Health",
    method: "GET",
    pathTemplate: "/healthz",
    summary: "Liveness",
    detail: "Process is up. No auth. scenarios is the count of built-in mock runners.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "Process is serving traffic." }],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["readyz", "admin-overview"],
  },
  {
    id: "readyz",
    group: "Health",
    method: "GET",
    pathTemplate: "/readyz",
    summary: "Readiness",
    detail: "Dependencies the process needs before it should take work. No auth.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "Ready to accept jobs." }],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["healthz"],
  },
  {
    id: "metrics",
    target: "Python",
    group: "Health",
    method: "GET",
    pathTemplate: "/metrics",
    summary: "Prometheus metrics",
    detail: "Read runtime metrics as text. Available on the Python execution plane.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: [],
  },
  {
    id: "openapi",
    target: "Python",
    group: "Health",
    method: "GET",
    pathTemplate: "/openapi.json",
    summary: "OpenAPI schema",
    detail: "Read the FastAPI route and schema document. Available on the Python execution plane.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: [],
  },
  {
    id: "swagger",
    target: "Python",
    group: "Health",
    method: "GET",
    pathTemplate: "/docs",
    summary: "Swagger UI",
    detail: "Read the Swagger UI document. Available on the Python execution plane.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: [],
  },
  {
    id: "swagger-redirect",
    target: "Python",
    group: "Health",
    method: "GET",
    pathTemplate: "/docs/oauth2-redirect",
    summary: "Swagger OAuth redirect",
    detail: "Read the Swagger OAuth callback document. Available on the Python execution plane.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: [],
  },
  {
    id: "redoc",
    target: "Python",
    group: "Health",
    method: "GET",
    pathTemplate: "/redoc",
    summary: "ReDoc",
    detail: "Read the ReDoc reference document. Available on the Python execution plane.",
    auth: "none",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: [],
  },
  {
    id: "evals-run",
    group: "Evals",
    method: "POST",
    pathTemplate: "/evals/run",
    summary: "Submit an eval",
    detail:
      "Returns immediately. Work continues in the background. run_id becomes job_id. A mock_scenario stays on the mock runner. Omitting it uses the benchmark runtime and can call a model when inference is configured. Sending an id that already exists returns that job instead of creating a second one.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "json",
    projects: [
      { id: "success-fast", label: "success-fast", hint: "Completes in about 150ms. Best first call.", build: () => evalBody("success-fast") },
      { id: "success-slow", label: "success-slow", hint: "About 3 seconds. Useful for watching progress.", build: () => evalBody("success-slow") },
      { id: "fail-run", label: "fail-run", hint: "Ends failed with mock_execution_failed.", build: () => evalBody("fail-run") },
      { id: "cancel-while-running", label: "cancel-while-running", hint: "Stays running so you can try cancel.", build: () => evalBody("cancel-while-running") },
      { id: "runtime", label: "Runtime", hint: "No mock_scenario. Can spend a live model call.", build: () => evalBody(null) },
    ],
    successStatuses: [202, 200],
    responses: [
      { status: 202, meaning: "Accepted. Poll status." },
      { status: 200, meaning: "This run_id already finished. Body status is the real job status." },
      { status: 400, meaning: "Invalid JSON or unknown mock_scenario." },
      { status: 401, meaning: "Service token rejected." },
      { status: 422, meaning: "Body failed the eval contract. Read issues." },
    ],
    jobStatuses: EVAL_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: EVAL_FOLLOW,
  },
  {
    id: "evals-status",
    group: "Evals",
    method: "GET",
    pathTemplate: "/evals/{job_id}/status",
    summary: "Eval status",
    detail: "Progress while the job runs. Poll this until status is completed, failed, or cancelled.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The run_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Current status, progress, and error_message." },
      { status: 404, meaning: "No eval with this id." },
    ],
    jobStatuses: EVAL_JOB_STATUSES,
    terminalStatuses: ["completed", "failed", "cancelled"],
    followUpIds: ["evals-results", "evals-trace", "evals-cancel", "admin-eval"],
  },
  {
    id: "evals-results",
    group: "Evals",
    method: "GET",
    pathTemplate: "/evals/{job_id}/results",
    summary: "Eval results",
    detail: "Per-sample scores. Only available when status is completed.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The run_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "summary plus one row per sample and model." },
      { status: 404, meaning: "Unknown job." },
      { status: 409, meaning: "results_not_ready. Status is still in the body. Poll status, then retry." },
    ],
    jobStatuses: EVAL_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["evals-status", "evals-trace", "admin-eval"],
  },
  {
    id: "evals-trace",
    group: "Evals",
    method: "GET",
    pathTemplate: "/evals/{job_id}/trace",
    summary: "Eval trace",
    detail: "Buffered trace events for runtime jobs. Mock scenarios may return an empty events list.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The run_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "events array, possibly empty." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["evals-status", "evals-results"],
  },
  {
    id: "evals-cancel",
    group: "Evals",
    method: "POST",
    pathTemplate: "/evals/{job_id}/cancel",
    summary: "Cancel an eval",
    detail: "Best-effort. cancelled is false when the job already finished. Use cancel-while-running if you need a job that is still in progress.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The run_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "{ job_id, cancelled }. Then read status to confirm." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["evals-status"],
  },
  {
    id: "synthesis-run",
    group: "Synthesis",
    method: "POST",
    pathTemplate: "/synthesis/run",
    summary: "Submit synthesis",
    detail:
      "Generates draft golden samples. from_contexts uses the contexts you send. from_documents in mock mode invents context from the file name and does not download the URL. Live synthesis mode may call a model. Reusing a finished job id returns 200 with that status.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "json",
    projects: [
      { id: "from-contexts", label: "from_contexts", hint: "Two short facts. Fastest way to see draft samples.", build: synthesisContexts },
      { id: "from-documents", label: "from_documents", hint: "Mock mode does not fetch download_url.", build: synthesisDocuments },
    ],
    successStatuses: [202, 200],
    responses: [
      { status: 202, meaning: "Accepted. Poll status until ready_for_review." },
      { status: 200, meaning: "This job_id already finished." },
      { status: 400, meaning: "Invalid JSON." },
      { status: 401, meaning: "Service token rejected." },
      { status: 422, meaning: "Body failed the synthesis contract." },
    ],
    jobStatuses: SYNTH_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: SYNTH_FOLLOW,
  },
  {
    id: "synthesis-status",
    group: "Synthesis",
    method: "GET",
    pathTemplate: "/synthesis/{job_id}/status",
    summary: "Synthesis status",
    detail: "Moves queued → parsing → generating → ready_for_review. Failed and cancelled stop the job.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Current status and progress." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: SYNTH_JOB_STATUSES,
    terminalStatuses: ["ready_for_review", "failed", "cancelled"],
    followUpIds: ["synthesis-results", "synthesis-cancel", "admin-synthesis"],
  },
  {
    id: "synthesis-results",
    group: "Synthesis",
    method: "GET",
    pathTemplate: "/synthesis/{job_id}/results",
    summary: "Draft samples",
    detail: "Available only when status is ready_for_review. 409 while parsing or generating is normal.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "draft_samples ready for review." },
      { status: 404, meaning: "Unknown job." },
      { status: 409, meaning: "results_not_ready. Keep polling status." },
    ],
    jobStatuses: SYNTH_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["synthesis-status", "admin-synthesis"],
  },
  {
    id: "synthesis-cancel",
    group: "Synthesis",
    method: "POST",
    pathTemplate: "/synthesis/{job_id}/cancel",
    summary: "Cancel synthesis",
    detail: "Best-effort cancel of an in-flight synthesis job.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "{ job_id, cancelled }." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["synthesis-status"],
  },
  {
    id: "matcher-run",
    group: "Quick Compare",
    method: "POST",
    pathTemplate: "/quick-compare/run",
    summary: "Submit Quick Compare",
    detail:
      "Runs one prompt across the models list. metadata.mock_scenario forces the mock runner. Omitting it uses live OpenRouter chat when that feature and an API key are configured, otherwise the service default scenario. partial-fail fails every model after the first. all-fail fails every model.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "json",
    projects: [
      { id: "success-fast", label: "success-fast", hint: "Both models return mock text.", build: () => quickCompareBody("success-fast") },
      { id: "partial-fail", label: "partial-fail", hint: "First model succeeds, the rest fail.", build: () => quickCompareBody("partial-fail") },
      { id: "all-fail", label: "all-fail", hint: "Every model returns an error output.", build: () => quickCompareBody("all-fail") },
      { id: "fail-run", label: "fail-run", hint: "The whole job fails before outputs.", build: () => quickCompareBody("fail-run") },
      { id: "live", label: "Live", hint: "No mock_scenario. Can call OpenRouter.", build: () => quickCompareBody(null) },
    ],
    successStatuses: [202, 200],
    responses: [
      { status: 202, meaning: "Accepted. Body includes scenario (openrouter means live)." },
      { status: 200, meaning: "This job_id already finished." },
      { status: 400, meaning: "Invalid JSON." },
      { status: 401, meaning: "Service token rejected." },
      { status: 422, meaning: "Body failed the quick-compare contract." },
    ],
    jobStatuses: QUICK_COMPARE_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: QUICK_COMPARE_FOLLOW,
  },
  {
    id: "matcher-status",
    group: "Quick Compare",
    method: "GET",
    pathTemplate: "/quick-compare/{job_id}/status",
    summary: "Quick Compare status",
    detail: "Poll until completed, failed, or cancelled. Mixed model failures can still complete, with error_message set.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Current status and progress." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: QUICK_COMPARE_JOB_STATUSES,
    terminalStatuses: ["completed", "failed", "cancelled"],
    followUpIds: ["matcher-results", "matcher-cancel", "admin-matcher"],
  },
  {
    id: "matcher-results",
    group: "Quick Compare",
    method: "GET",
    pathTemplate: "/quick-compare/{job_id}/results",
    summary: "Quick Compare outputs",
    detail: "One output per model once status is completed. A failed model is an output with error, not a failed HTTP call.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "outputs array. error_message when some models failed." },
      { status: 404, meaning: "Unknown job." },
      { status: 409, meaning: "results_not_ready." },
    ],
    jobStatuses: QUICK_COMPARE_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["matcher-status", "admin-matcher"],
  },
  {
    id: "matcher-cancel",
    group: "Quick Compare",
    method: "POST",
    pathTemplate: "/quick-compare/{job_id}/cancel",
    summary: "Cancel Quick Compare",
    detail: "Best-effort cancel of an in-flight Quick Compare job.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "The job_id you submitted." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "{ job_id, cancelled }." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["matcher-status"],
  },
  {
    id: "admin-overview",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/overview",
    summary: "Job counts",
    detail: "Totals and active counts for eval, synthesis, and Quick Compare jobs this process knows about, plus mock scenario names.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "Counts and scenarios." }],
    jobStatuses: [],
    terminalStatuses: [],
    followUpIds: ["admin-evals", "admin-synthesis-list", "admin-matcher-list"],
  },
  {
    id: "admin-evals",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/evals",
    summary: "List eval jobs",
    detail: "Summaries only. Open a job id for the redacted payload, a short results preview, and a trace preview.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "{ jobs, total }." }],
    jobStatuses: EVAL_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["admin-eval", "evals-status"],
  },
  {
    id: "admin-eval",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/evals/{job_id}",
    summary: "Eval job detail",
    detail: "Stored request with secrets redacted, plus previews of results and trace. The full results and trace routes return the complete payloads.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "Eval run_id." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Summary, redacted payload, previews." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: EVAL_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["evals-status", "evals-results", "evals-trace"],
  },
  {
    id: "admin-synthesis-list",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/synthesis",
    summary: "List synthesis jobs",
    detail: "Summaries of synthesis jobs, including mode and draft sample count.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "{ jobs, total }." }],
    jobStatuses: SYNTH_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["admin-synthesis", "synthesis-status"],
  },
  {
    id: "admin-synthesis",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/synthesis/{job_id}",
    summary: "Synthesis job detail",
    detail: "Redacted request and a preview of draft samples. Full drafts are on the results route once the job is ready_for_review.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "Synthesis job_id." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Summary, redacted payload, draft preview." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: SYNTH_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["synthesis-status", "synthesis-results"],
  },
  {
    id: "admin-matcher-list",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/quick-compare",
    summary: "List matcher jobs",
    detail: "Summaries of Quick Compare jobs, including scenario and model count.",
    auth: "bearer",
    pathParams: [],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [{ status: 200, meaning: "{ jobs, total }." }],
    jobStatuses: QUICK_COMPARE_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["admin-matcher", "matcher-status"],
  },
  {
    id: "admin-matcher",
    group: "Admin",
    method: "GET",
    pathTemplate: "/admin/jobs/quick-compare/{job_id}",
    summary: "Quick Compare job detail",
    detail: "Redacted request and a preview of outputs. Full outputs are on the results route once the job is completed.",
    auth: "bearer",
    pathParams: [{ name: "job_id", label: "job_id", hint: "Quick Compare job_id." }],
    bodyKind: "none",
    projects: [],
    successStatuses: [200],
    responses: [
      { status: 200, meaning: "Summary, redacted payload, output preview." },
      { status: 404, meaning: "Unknown job." },
    ],
    jobStatuses: QUICK_COMPARE_JOB_STATUSES,
    terminalStatuses: [],
    followUpIds: ["matcher-status", "matcher-results"],
  },
];

const MOCK_ALIASES: Record<string, string> = {
  "matcher-run": "/quick-compare/run",
  "matcher-status": "/quick-compare/{job_id}/status",
  "matcher-results": "/quick-compare/{job_id}/results",
  "matcher-cancel": "/quick-compare/{job_id}/cancel",
  "admin-matcher-list": "/admin/jobs/quick-compare",
  "admin-matcher": "/admin/jobs/quick-compare/{job_id}",
};

export const OPERATIONS: ConsoleOperation[] = [
  ...PRIMARY_OPERATIONS,
  ...PRIMARY_OPERATIONS.filter(({ id }) => ["openapi", "swagger", "swagger-redirect", "redoc"].includes(id))
    .map((operation): ConsoleOperation => ({
      ...operation,
      id: operation.id + "-head",
      method: "HEAD",
    })),
  ...PRIMARY_OPERATIONS.filter(({ id }) => id in MOCK_ALIASES)
    .map((operation): ConsoleOperation => ({
      ...operation,
      id: operation.id + "-mock-alias",
      pathTemplate: MOCK_ALIASES[operation.id],
      detail: "Legacy alias on the Node mock. " + operation.detail,
      target: "Node mock",
    })),
];

export const CONSOLE_FLOWS: ConsoleFlow[] = [
  {
    id: "wake-up",
    title: "Is the service up?",
    summary: "Liveness, readiness, then how many jobs it is holding.",
    steps: [
      { operationId: "healthz", label: "Liveness" },
      { operationId: "readyz", label: "Readiness" },
      { operationId: "admin-overview", label: "Counts" },
    ],
  },
  {
    id: "eval-fast",
    title: "Run a mock eval",
    summary: "Submit success-fast, poll status, then read results and the trace.",
    steps: [
      { operationId: "evals-run", projectId: "success-fast", label: "Submit" },
      { operationId: "evals-status", label: "Status" },
      { operationId: "evals-results", label: "Results" },
      { operationId: "evals-trace", label: "Trace" },
    ],
  },
  {
    id: "synthesis",
    title: "Draft goldens",
    summary: "Submit contexts, poll until ready_for_review, then read draft samples.",
    steps: [
      { operationId: "synthesis-run", projectId: "from-contexts", label: "Submit" },
      { operationId: "synthesis-status", label: "Status" },
      { operationId: "synthesis-results", label: "Drafts" },
    ],
  },
  {
    id: "matcher",
    title: "Match a prompt",
    summary: "Mock two models, including a partial failure, then read outputs.",
    steps: [
      { operationId: "matcher-run", projectId: "partial-fail", label: "Submit" },
      { operationId: "matcher-status", label: "Status" },
      { operationId: "matcher-results", label: "Outputs" },
    ],
  },
];

export function getOperation(id: string): ConsoleOperation | undefined {
  return OPERATIONS.find((operation) => operation.id === id);
}

export function prepareInvoke(input: {
  operationId: unknown;
  pathParams?: unknown;
  body?: unknown;
}): PreparedInvoke {
  if (typeof input.operationId !== "string") {
    throw new ExecutionPlaneConsoleError("operationId is required", "invalid_operation");
  }
  const operation = getOperation(input.operationId);
  if (!operation) {
    throw new ExecutionPlaneConsoleError(`Unknown operation ${input.operationId}`, "unknown_operation");
  }

  const rawParams =
    input.pathParams === undefined
      ? {}
      : input.pathParams;
  if (typeof rawParams !== "object" || rawParams === null || Array.isArray(rawParams)) {
    throw new ExecutionPlaneConsoleError("pathParams must be an object", "invalid_path_params");
  }

  let path = operation.pathTemplate;
  for (const param of operation.pathParams) {
    const value = String((rawParams as Record<string, unknown>)[param.name] ?? "").trim();
    if (!value) {
      throw new ExecutionPlaneConsoleError(`${param.name} is required`, "missing_path_param");
    }
    if (!JOB_ID.test(value)) {
      throw new ExecutionPlaneConsoleError(
        `${param.name} may only contain letters, numbers, ".", "_", and "-"`,
        "invalid_path_param",
      );
    }
    path = path.replace(`{${param.name}}`, encodeURIComponent(value));
  }
  if (path.includes("{") || path.includes("}") || path.includes("..") || !path.startsWith("/")) {
    throw new ExecutionPlaneConsoleError("Resolved path is not allowed", "invalid_path");
  }

  if (operation.bodyKind === "none") {
    return { operationId: operation.id, method: operation.method, path };
  }

  const body = input.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ExecutionPlaneConsoleError("Request body must be a JSON object", "invalid_body");
  }
  const encoded = JSON.stringify(body);
  if (encoded.length > MAX_BODY_CHARS) {
    throw new ExecutionPlaneConsoleError("Request body is too large", "body_too_large");
  }
  return {
    operationId: operation.id,
    method: operation.method,
    path,
    body: body as Record<string, unknown>,
  };
}

export function readJobId(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  if (typeof record.job_id === "string" && record.job_id) return record.job_id;
  if (typeof record.run_id === "string" && record.run_id) return record.run_id;
  return null;
}

export function readJobStatus(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const status = (body as { status?: unknown }).status;
  return typeof status === "string" && status ? status : null;
}

/** Job ids from a submit response or an admin list payload. */
export function readJobIds(body: unknown): string[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) return [];
  const jobs = (body as { jobs?: unknown }).jobs;
  if (Array.isArray(jobs)) {
    const ids = jobs
      .map((job) => readJobId(job))
      .filter((id): id is string => Boolean(id));
    return [...new Set(ids)].slice(0, 20);
  }
  const single = readJobId(body);
  return single ? [single] : [];
}

export function clipForHistory(value: unknown, maxChars = HISTORY_CHARS): unknown {
  let text: string;
  try {
    text = JSON.stringify(value) ?? "null";
  } catch {
    return { truncated: true, preview: "[unserializable]" };
  }
  if (text.length <= maxChars) return value;
  return { truncated: true, bytes: text.length, preview: text.slice(0, 2000) };
}
