# Cross-Service Contracts — `contracts/` (PYTHON MIRROR)

> **⚠️ SHARED CONTRACTS — MIRROR OF THE WEB REPO**
>
> This folder is a **mirror** of `wisestackai-web/contracts/`. The web repo is the **canonical source**. Do not edit schemas here directly without first opening a PR against the web repo and following the sync workflow.
>
> | Side | Path | Role |
> | --- | --- | --- |
> | Web repo | `wisestackai-web/contracts/` | **Canonical** — schemas originate there. |
> | **This (python) repo** | `wisestackai-api/contracts/` | **Mirror** — kept in sync. |

---

## What lives here (after sync)

- 7 JSON Schema files (one per cross-service message). See [`design.md`](./design.md) for the inventory and Python bindings.
- This README (sync workflow + ownership).
- `design.md` (Python-side perspective: Pydantic / `app/core/schemas.py` bindings).
- `.checksums.txt` — sha256 manifest committed to verify sync.

## Editing rules (recap)

1. **Schema edits originate in the web repo.** If you need a new field, open a PR in `wisestackai-web/contracts/`.
2. **Pydantic regeneration happens here** after the web PR lands:
   ```bash
   datamodel-code-generator \
       --input contracts/ \
       --input-file-type jsonschema \
       --output services/execution-plane/app/core/schemas.py \
       --output-model-type pydantic_v2.BaseModel \
       --use-schema-description --use-field-description
   ```
3. **Verify checksums match the web repo's manifest.** CI fails the build if `sha256sum contracts/*.schema.json` differs from `contracts/.checksums.txt`.
4. **Run the cross-language fixture tests:** `pytest tests/contracts/` — these load JSON fixtures sourced from the web repo and parse them through the regenerated Pydantic models.

## Sync workflow (paired PR pattern)

```
1. Web PR opens with schema changes.
2. Python PR opens with:
   ├─ Updated contracts/*.schema.json (copy from web PR branch)
   ├─ Updated contracts/.checksums.txt
   ├─ Regenerated app/core/schemas.py
   └─ New / updated tests/contracts/fixtures/*.json
3. Both PRs reviewed and merged together.
```

CI gates on the Python side:

| Check | Command | What it does |
|-------|---------|--------------|
| Checksum match | `scripts/check-contract-checksums.sh` | Recomputes sha256 over `contracts/*.schema.json` and diffs against `.checksums.txt`. |
| Pydantic regen drift | `scripts/check-schemas-regen.sh` | Re-runs `datamodel-code-generator`; fails if output differs from committed `app/core/schemas.py`. |
| Cross-language fixture parsing | `pytest tests/contracts/` | Parses every fixture against the generated models. |

## Contract ownership (recap)

| Schema | Owner | Why |
|--------|-------|-----|
| `eval-run-request.schema.json` | web | Control Plane builds this. |
| `execution-status-update.schema.json` | python | Execution Plane emits this. |
| `trace-event.schema.json` | python | Sandbox emits this. |
| `tool-call-payload.schema.json` | python | Embedded in TraceEvent. |
| `tool-result-payload.schema.json` | python | Embedded in TraceEvent. |
| `evaluation-result.schema.json` | python | Execution Plane emits this. |
| `sandbox-spawn-request.schema.json` | python | Execution Plane emits this. |

"Owner" = the side most likely to author breaking changes. Both sides review every PR regardless.

## Where to read next

- **Python bindings (this folder):** [`design.md`](./design.md) — describes each schema and its `app/core/schemas.py` Pydantic class.
- **Service consumers:** `services/execution-plane/design.md` and `services/sandbox-runtime/design.md`.
- **Web bindings (other repo):** `wisestackai-web/src/lib/modules/cross-service-contracts/design.md`.
