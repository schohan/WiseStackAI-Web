# Cross-Service Contracts — `contracts/` (CANONICAL SOURCE)

> **⚠️ SHARED CONTRACTS — DO NOT EDIT WITHOUT COORDINATION**
>
> This folder is the **canonical source of truth** for every wire format that crosses a service boundary. The Python project (`wisestackai-api`) keeps a **mirror** of this folder; both sides validate payloads against these schemas.
>
> | Side | Path | Role |
> | --- | --- | --- |
> | **This (web) repo** | `wisestackai-web/contracts/` | **Canonical** — schemas live here first. |
> | Python repo | `wisestackai-api/contracts/` | **Mirror** — kept in sync via the workflow below. |

---

## What lives here

- JSON Schema files for every cross-service message (eval run + golden synthesis). See [`design.md`](./design.md) for the eval inventory; synthesis schemas are `golden-synthesis-*.schema.json`. Product: [`docs/00-product/golden-synthesis.md`](../docs/00-product/golden-synthesis.md).
- This README (sync workflow + ownership).
- `design.md` (web-side perspective: TS / zod / `cross-service-contracts` module bindings).

## Editing rules

1. **Every change is a PR against this folder.** Schema changes propose breakage, so they must be reviewed by both web and Python owners.
2. **Bump `$id` version on breaking changes** (e.g. `…/v1/eval-run-request.json` → `…/v2/…`). Additive changes stay on the same major.
3. **Write a fixture** under `__tests__/fixtures/` (used by both sides' test suites) that exercises the change.
4. **Run both validators:**
   - Web side: `pnpm contracts:check`
   - Python side: `pytest tests/contracts/`
5. **Sync to the Python project** (see workflow below) **before merging the web PR**.

## Sync workflow (web → python)

The Python project is a separate repo. Choose ONE strategy and stick to it:

### Option A — Manual copy (default, MVP)

1. Open a PR in this repo with the schema changes.
2. Copy `contracts/*.schema.json` from this branch into the Python project's `contracts/` folder.
3. Open a paired PR in the Python project that bumps the schemas and regenerates Pydantic models (`datamodel-code-generator`).
4. Merge both PRs together.
5. CI on the Python side runs a checksum check: `sha256sum contracts/*.schema.json` must match the version recorded in `contracts/.checksums.txt`. The web CI emits this checksum on every release.

### Option B — Git subtree (when contracts churn settles)

1. In the Python project: `git subtree add --prefix=contracts <web-repo-url> main --squash` (one-time).
2. To pull updates: `git subtree pull --prefix=contracts <web-repo-url> main --squash`.
3. The Python repo never edits `contracts/` directly; all schema edits originate here.

### Option C — Published npm/PyPI artifact (when contracts mature)

- Publish `@wisestackai/contracts` (npm) and `wisestackai-contracts` (PyPI), each containing the same JSON Schemas + language-specific bindings.
- Both projects depend on the published artifact.
- Out of scope for MVP; revisit after Phase F of the master plan.

## Drift detection

CI on **both** sides runs:

```bash
sha256sum contracts/*.schema.json | sort > /tmp/contracts.checksums
diff -u contracts/.checksums.txt /tmp/contracts.checksums
```

A non-zero diff fails the build. The expected checksum is committed in this repo as `contracts/.checksums.txt` and copied to the Python repo as part of the sync workflow.

## Contract ownership

| Schema | Owner | Why |
|--------|-------|-----|
| `eval-run-request.schema.json` | web | Control Plane builds this. |
| `execution-status-update.schema.json` | python | Execution Plane emits this. |
| `trace-event.schema.json` | python | Sandbox emits this. |
| `tool-call-payload.schema.json` | python | Embedded in TraceEvent. |
| `tool-result-payload.schema.json` | python | Embedded in TraceEvent. |
| `evaluation-result.schema.json` | python | Execution Plane emits this. |
| `golden-synthesis-request.schema.json` | web | Control Plane builds this when a synthesis job starts. |
| `golden-synthesis-status.schema.json` | python | Execution Plane emits job status. |
| `golden-synthesis-result.schema.json` | python | Execution Plane emits draft goldens. |
| `sandbox-spawn-request.schema.json` | python | Execution Plane emits this. |

Owner = "primary author of breaking changes". Both sides still review every PR.

## Where to read next

- **TS bindings (this repo):** `src/lib/modules/cross-service-contracts/design.md`.
- **Python bindings (sister repo):** `python-service-plan/contracts/design.md` in this repo's handoff package, or the equivalent file in the Python project once copied over.
