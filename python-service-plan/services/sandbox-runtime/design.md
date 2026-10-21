# Service: sandbox-runtime

> **Withdrawn.** Do not build this service. Sandbox containers are out of the execution-plane plan. The live plan is [`src-api/IMPLEMENTATION-PLAN.md`](../../../src-api/IMPLEMENTATION-PLAN.md). The rest of this file is historical design only.

> **Project:** This note was written when the execution plane was expected to live in a separate `wisestackai-api` repo. That split did not happen.

## Responsibility

Provide **isolated, ephemeral execution environments** for agent runs and tool execution. The Execution Plane spawns a sandbox per agent task; the sandbox runs the agent, streams trace events, and is destroyed at the end of the run.

Implements §4 of the requirements doc — isolation, determinism, security, lifecycle.

## Position in the architecture

```
Execution Plane                                      ◄── same Python project
   │  SandboxClient.spawn(SandboxSpawnRequest)
   ▼
SandboxManager (Python orchestrator, in-process inside Execution Plane container)
   │  docker run --rm --network=none --memory=... --cpus=... wisestack/sandbox:<tag>
   ▼
Sandbox Container (ephemeral)                        ◄── this image
   │  entrypoint.py reads SandboxSpawnRequest from /work/spawn.json
   │  loads tool registry → instantiates agent → runs task
   │  emits TraceEvents on stdout (newline-delimited JSON)
   ▼
Execution Plane reads stdout → forwards to TraceRecorder → batched HTTP to web Control Plane
```

The sandbox runtime ships in two pieces, both inside the Python project:

1. **`sandbox-image/`** — the Docker image that `docker build`s into `wisestack/sandbox:<tag>`. Self-contained Python entrypoint that runs inside the container.
2. **`orchestrator/`** — Python module imported by the Execution Plane that manages container lifecycle (`SandboxManager`, `ToolInjector`, `ResourceLimiter`).

`orchestrator/` lives here (not under `services/execution-plane/app/sandbox/`) so it can be vendored into a future K8s controller without coupling to FastAPI.

## Technology

| Layer | Choice | Notes |
|-------|--------|-------|
| Runtime | Docker (Engine 24+) | Future: K8s Jobs (same `SandboxSpawnRequest` contract) |
| Container OS | `python:3.12-slim` | Multi-stage build to keep image <250MB |
| Trace transport | Newline-delimited JSON on stdout | Simple, no shared volume needed |
| Tool injection | Python plugin loader | Tools resolved by name from registry |
| Time bound | `--stop-timeout` + watchdog inside container | Hard kill on timeout |
| Network | `--network=none` by default; configurable per request | Spec: limit network access |
| Filesystem | tmpfs `/work`, read-only root | Spec: prevent host filesystem access |

## File Layout (suggested, inside the Python project)

```
services/sandbox-runtime/
├── design.md                           # this file
├── README.md
├── sandbox-image/
│   ├── Dockerfile                      # multi-stage: builder + slim runtime
│   ├── pyproject.toml                  # minimal deps for the sandbox harness
│   ├── entrypoint.py                   # CLI entrypoint inside the container
│   ├── harness/
│   │   ├── __init__.py
│   │   ├── trace_streamer.py           # TraceStreamer — emits TraceEvents to stdout
│   │   ├── agent_runner.py             # AgentRunner — instantiates + runs the agent
│   │   ├── tool_loader.py              # ToolLoader — registers tools per request
│   │   ├── deterministic.py            # seed control, time freeze, RNG hooks
│   │   └── schemas.py                  # Pydantic mirror of SandboxSpawnRequest + TraceEvent (from contracts/)
│   └── adapters/
│       ├── __init__.py
│       ├── langchain_runner.py         # for LangChain agents
│       ├── openai_runner.py            # for OpenAI Agents SDK
│       └── custom_runner.py            # protocol-only runner for custom agents
└── orchestrator/
    ├── __init__.py
    ├── sandbox_manager.py              # SandboxManager
    ├── tool_injector.py                # ToolInjector (host-side tool catalog → SpawnRequest.tool_registry)
    ├── resource_limiter.py             # ResourceLimiter
    ├── docker_backend.py               # DockerBackend — concrete docker SDK calls
    ├── kubernetes_backend.py           # KubernetesBackend — stub for future K8s
    └── tests/
        ├── test_sandbox_manager.py
        ├── test_resource_limiter.py
        └── test_docker_backend.py
```

## Class Inventory

### `orchestrator.sandbox_manager.SandboxManager`

| Method | Purpose |
|--------|---------|
| `__init__(self, backend: SandboxBackend, default_image_tag: str)` | DI; backend is `DockerBackend` for now. |
| `async spawn(self, req: SandboxSpawnRequest) -> SandboxHandle` | Materialize spawn request → call backend.run → return handle that exposes `stream_trace()` and `wait()`. |
| `async destroy(self, sandbox_id: str) -> None` | Backend.kill + remove. Idempotent. |
| `async list_active(self) -> list[SandboxHandle]` | For ops + leak detection. |

### `orchestrator.tool_injector.ToolInjector`

| Method | Purpose |
|--------|---------|
| `materialize(self, requested_tools: list[ToolSpec], policy: ToolPolicy) -> list[ResolvedTool]` | Resolve names → mock vs real vs hybrid tools. Policy enforces what tools are allowed for a given org/scenario. |
| `register_default_mocks(self) -> None` | Built-in mock tools (`echo_tool`, `sleep_tool`, `fail_tool`) for tests. |

### `orchestrator.resource_limiter.ResourceLimiter`

| Method | Purpose |
|--------|---------|
| `apply(self, container_args: dict, limits: SandboxLimits) -> dict` | Mutates container args dict to add `--memory`, `--cpus`, `--network`, `--read-only`, `--tmpfs /work`, `--security-opt no-new-privileges`. |
| `validate(self, limits: SandboxLimits) -> None` | Reject obviously dangerous configs (e.g. memory > 8GB without override). |

### `orchestrator.docker_backend.DockerBackend`

Implements `SandboxBackend` protocol.

| Method | Purpose |
|--------|---------|
| `async run(self, image: str, args: dict, spawn_payload: dict) -> RunningContainer` | `docker run` with stdin attached for the spawn payload. Returns object with `stdout_iter()`, `wait()`, `kill()`. |
| `async kill(self, container_id: str) -> None` | `docker kill`. Idempotent. |
| `async cleanup_leaked(self, max_age_s: int) -> int` | Reaper for containers older than threshold (matches `wisestack-sandbox-` label). |

### `sandbox-image/entrypoint.py`

```python
def main() -> int:
    """Entrypoint inside the sandbox container.

    1. Read SandboxSpawnRequest from stdin (or /work/spawn.json fallback).
    2. Apply deterministic.seed(req.agent_config.seed) if present.
    3. ToolLoader.load(req.tool_registry) → list of callable Tools.
    4. Pick AgentRunner adapter based on agent_config.framework.
    5. Run agent on req.task; TraceStreamer emits events as they happen.
    6. On finish or timeout, emit a final state_update event.
    7. Exit 0 on success, non-zero on internal failure (failure surface to Execution Plane).
    """
```

### `sandbox-image/harness.trace_streamer.TraceStreamer`

| Method | Purpose |
|--------|---------|
| `emit(self, event_type: str, payload: dict, step_id: str | None = None, parent_step_id: str | None = None) -> None` | Serialize as JSON, write line to stdout, flush. |
| `tool_call(self, tool_name: str, arguments: dict, call_id: str) -> None` | Convenience wrapper. |
| `tool_result(self, tool_name: str, result: dict, success: bool, duration_ms: float, call_id: str) -> None` | Convenience wrapper. |
| `agent_message(self, content: str) -> None` | Convenience wrapper. |
| `error(self, message: str, traceback: str | None = None) -> None` | Convenience wrapper. |

### `sandbox-image/harness.agent_runner.AgentRunner` (Protocol)

```python
class AgentRunner(Protocol):
    async def run(self, task: dict, tools: list[Tool], streamer: TraceStreamer) -> dict: ...
```

Concrete implementations: `LangChainAgentRunner`, `OpenAIAgentRunner`, `CustomAgentRunner`.

### `sandbox-image/harness.tool_loader.ToolLoader`

| Method | Purpose |
|--------|---------|
| `load(self, registry: list[ToolSpec]) -> list[Tool]` | Resolve tool specs → callable wrappers; mock tools generated inline; real tools loaded from `harness.tools.*` modules. |
| `validate(self, registry: list[ToolSpec]) -> list[str]` | Validation errors before run starts. |

### `sandbox-image/harness.deterministic`

| Function | Purpose |
|----------|---------|
| `seed(value: int) -> None` | Seed `random`, `numpy.random` if importable, hash randomization (best-effort). |
| `freeze_time(at: datetime) -> Iterator[None]` | Optional context manager for replay testing. |

## Sandbox Spawn Request → Container Flow

1. Execution Plane builds `SandboxSpawnRequest` (validated via the Pydantic model generated from `contracts/sandbox-spawn-request.schema.json`).
2. `SandboxManager.spawn(req)`:
   - `ResourceLimiter.validate(req.limits)`.
   - `ToolInjector.materialize(req.tool_registry, policy=org_policy)` — selects mock vs real tools.
   - `ResourceLimiter.apply(args, req.limits)` — sets cgroup limits.
   - `DockerBackend.run(image, args, spawn_payload)` — `docker run` with `--label wisestack-sandbox-<run_id>`.
3. Container starts; `entrypoint.py` reads spawn payload from stdin; runs agent.
4. Each `TraceStreamer.emit` writes one JSON line to stdout.
5. Execution Plane consumes stdout via `RunningContainer.stdout_iter()` → forwards to `TraceRecorder`.
6. Container exits when agent run completes (or on timeout — `ResourceLimiter` set `--stop-timeout`).
7. `SandboxManager.destroy(sandbox_id)` removes the container.

## Security Posture (per requirements §Security)

| Requirement | Enforcement |
|-------------|-------------|
| Disable privileged mode | `--privileged=false` (default); `--security-opt no-new-privileges`. |
| Limit network access | `--network=none` by default; if a tool needs net, specific egress allowlist via a sidecar proxy (out of MVP). |
| Limit memory/CPU | `--memory`, `--memory-swap`, `--cpus`. Validated by `ResourceLimiter`. |
| Prevent host filesystem access | Read-only root + tmpfs `/work`; no host volume mounts in MVP. |
| Drop capabilities | `--cap-drop=ALL` then add only what's required (none, by default). |
| User | Container runs as non-root (`USER 10001` in Dockerfile). |
| Time bound | `--stop-timeout` + harness-side `asyncio.wait_for(..., timeout=req.limits.timeout_seconds)`. |

## Determinism (per requirements §Determinism)

- Optional `agent_config.seed` propagates to `harness.deterministic.seed`.
- Replayable runs require:
  1. Same image tag (immutable).
  2. Same model + provider (frozen by `model_config`).
  3. Frozen tool implementations (use `mock` tool type for byte-perfect replay).
- Mocked tools: `tool_registry[i].type === "mock"` skips real execution; returns `tool_registry[i].spec.fixture` deterministically.

## Invariants

- The image **never** persists data; `--rm` ensures deletion on exit.
- The image has no AWS / GCP / Stripe SDKs unless explicitly added — minimum surface.
- All container labels include `wisestack-sandbox-<run_id>` for ops + reaper.
- The sandbox runtime never opens its own outbound HTTP calls; the agent harness may, gated by tool policy.
- Failure inside the sandbox exits non-zero and the stderr is captured + forwarded as a final `error` TraceEvent.

## Test Coverage Goals

- `SandboxManager.spawn` with the mock backend (no real Docker) produces a `SandboxHandle` whose `stream_trace()` yields the events the mock emits.
- `ResourceLimiter.apply` adds the right flags for given limits and rejects invalid configs.
- `ToolInjector.materialize` honours policy: a tool not in the allowlist is replaced with a `denied` mock.
- `entrypoint.py` end-to-end smoke test (run inside Docker via tests/integration/) processes a synthetic spawn payload, emits at least one tool_call/tool_result, exits 0.
- Reaper unit test: `cleanup_leaked` removes containers older than threshold and skips fresh ones.

## Deployment Notes

- MVP: Docker socket from Execution Plane container (`-v /var/run/docker.sock:/var/run/docker.sock`). Acceptable risk for staging; production should isolate with a dedicated sandbox host or K8s.
- Phase 2: `KubernetesBackend` — same `SandboxManager` interface, runs sandboxes as Pods/Jobs in a namespaced cluster with NetworkPolicies.
- Image tags pinned per release; CI publishes `wisestack/sandbox:<git-sha>` and `:<semver>`.
