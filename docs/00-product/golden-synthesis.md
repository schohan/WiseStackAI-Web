# Golden synthesis — product requirements

**Status:** Implemented (feature-flagged)  
**Tier:** 1 (Team / MVP)  
**Use cases:** [UC-1.12](user-stories-by-module.md), extends [UC-1.6](user-stories-by-module.md)  
**Module:** [`docs/03-modules/golden-synthesis/`](../03-modules/golden-synthesis/module-context.md)  
**Ops view:** [`platform-ops.md`](platform-ops.md) (`/app/admin/ops#synthesis`)

Golden synthesis is a **third way to create a golden dataset**. Instead of uploading finished JSON/CSV rows or copying a sample catalog, an engineer supplies source text and the platform generates **draft** input / expected-output rows for review. Committed drafts become a normal golden dataset used by custom benchmarks (UC-1.7).

---

## Problem

Teams often have domain documents (PDFs, FAQs, product copy) but not a labeled test set. Building goldens by hand is slow and blocks benchmarks. Synthesis turns existing context into reviewable draft goldens so benchmarks can start sooner, while a human still decides what is saved.

---

## Personas and permissions

| Persona | What they do |
| --- | --- |
| **AI/ML Engineer** (primary) | Upload documents or paste contexts, start a job, review drafts, commit or cancel |
| **Superadmin** | Monitor jobs across tenants on Platform Ops; inspect payloads; cancel stuck jobs |

Tenant APIs require `dataset.create` (start, upload, commit, cancel) or `dataset.read` (poll status). Superadmin ops routes require the `superadmin` role.

Gated by `FEATURE_GOLDEN_SYNTHESIS` (`true` / `1`). In non-production the flag defaults **on**; in production it must be set explicitly.

---

## Dataset intake paths (all of UC-1.6 / UC-1.12)

On a project's Datasets tab (`/app/projects/:id/datasets`), dataset creation supports:

| Path | When to use | Result |
| --- | --- | --- |
| **Upload file** | Engineer already has labeled rows (JSON/CSV) | Dataset created immediately |
| **From sample catalog** | Copy a platform sample into the org | Dataset created immediately (org copy) |
| **From documents** | Engineer has PDF, txt, md, or docx files | Synthesis job → draft rows → review → commit |
| **From contexts** | Engineer can paste themed text chunks | Same synthesis pipeline as documents |

Both synthesis paths feed the same execution-plane job. Use contexts when the text is already in hand; use documents when files need parsing.

---

## User-facing features

### From documents

1. Fill dataset metadata (name, optional description). The dataset belongs to the current project.
2. Upload one or more files (`.pdf`, `.txt`, `.md`, `.docx`). Each file becomes one **context** after parse.
3. Set synthesis options, then **Generate Goldens**.
4. Wait until the job is `ready_for_review`.
5. Review, edit, or drop draft rows; save to create the dataset.

### From contexts

**Context groups** are themed sets of text chunks (background knowledge, docs, FAQs). Each group can produce up to **max goldens per context** draft rows.

- Add a group per topic.
- Paste text; separate chunks inside a group with a line containing only `---`.
- Same options, generate, review, and commit flow as documents.

### Synthesis options

| Option | Default | Constraint | Meaning |
| --- | --- | --- | --- |
| Max goldens per context | 2 | Integer 1–20 | Draft Q&A rows per document or context group |
| Generate expected outputs | true | Boolean | Include ground-truth answers on each draft row |

UI also treats jobs as **single-turn**. Estimated credits scale with context/document count × max goldens, plus a per-document parse cost (see [Credits](#credits)).

### Review and commit

When generation finishes, the engineer reviews each draft row (input, expected output, optional context / source file / criteria). They may edit or remove rows. Saving:

1. Requires at least one sample and job status `ready_for_review`.
2. Deducts **credits charged** (if any) with reason `golden_synthesis`.
3. Creates a golden dataset via the dataset module.
4. Marks the job `committed` and stores `resultDatasetId`.

Drafts are **not** a dataset until commit. The committed dataset is otherwise identical to an uploaded one and can be used in benchmarks.

### Cancel

The engineer (or a Superadmin from Platform Ops) can cancel an in-flight job. Status becomes `cancelled`. No dataset is created; credits are not deducted.

---

## Job lifecycle

Control-plane collection: `goldenSynthesisJobs`. Execution-plane terminal success is `ready_for_review` (not `completed`). `committed` exists only after the user saves.

```
queued → parsing (documents) → generating → ready_for_review → committed
                              ↘ failed
                              ↘ cancelled
```

| Status | Meaning | Active? |
| --- | --- | --- |
| `queued` | Job accepted; waiting for the execution plane | Yes |
| `parsing` | Source documents being read | Yes |
| `generating` | Draft goldens being produced | Yes |
| `ready_for_review` | Drafts available; human review | No |
| `failed` | Generation failed (`errorMessage` set) | No |
| `cancelled` | User or ops cancelled | No |
| `committed` | Drafts saved as a golden dataset | No |

Provider today: **`deepeval`**. Modes: **`from_contexts`** | **`from_documents`** | **`from_images`** (vision model pre-fills field values for each document image of a field extraction dataset) | **`draft_criteria`** (turns a description of a good answer into 3–10 pass/fail criteria for a dataset; no cases, no credits, never committed). See [datasets, task types and criteria](../02-architecture/08-datasets-and-criteria.md).

---

## Credits

Internal currency (see billing credit-cost table):

| Unit | Credits |
| --- | --- |
| Per synthesized golden (on successful generation) | 2 |
| Per source document parsed | 1 |

- **Estimated** at job create: `(contextCount × maxGoldensPerContext × 2) + (documentCount × 1)`.
- **Charged** when drafts are ready: `(draftCount × 2) + (documentCount × 1)`.
- **Deducted** from the org balance on **commit**, not at start. Failed or cancelled jobs do not deduct.

---

## Control plane vs execution plane

| Layer | Role |
| --- | --- |
| **Control plane** (this web app) | Auth, tenancy, credits, MongoDB job record, document storage, review/commit, audit |
| **Execution plane** (Python FastAPI or local mock) | Parse and generate drafts. Python persists jobs in its job database. The local mock keeps them in memory. |

The browser never calls the execution plane. Astro APIs submit `POST /synthesis/run` and poll `/synthesis/{job_id}/status` and `/results`. Wire formats: `contracts/golden-synthesis-*.schema.json`.

Persisted jobs survive process restart. Live execution-plane jobs do not.

---

## Audit

| Action | When |
| --- | --- |
| `dataset.document.uploaded` | Source file stored |
| `dataset.synthesis.started` | Job created and dispatched |
| `dataset.synthesis.committed` | Dataset created from drafts |
| `dataset.synthesis.cancelled` | Job cancelled |

---

## UI and APIs (product surface)

| Surface | Location |
| --- | --- |
| Tenant UI | `/app/projects/:id/datasets` — From documents / From contexts / review |
| Tenant APIs | `POST /api/orgs/:orgId/datasets/documents`; `POST/GET/DELETE .../synthesis-jobs`; `POST .../synthesis-jobs/:id/commit` |
| Superadmin UI | `/app/admin/ops#synthesis` |
| Superadmin APIs | `/api/admin/ops/synthesis-jobs`, `/api/admin/ops/execution-plane/synthesis/:jobId` |

---

## Out of scope (current)

- Providers other than DeepEval.
- Multi-turn conversation goldens (`singleTurn` is always true).
- Charging credits at job start (charge is on commit).
- Tenant-facing job history list (engineers stay in the intake flow; Superadmins use Platform Ops).
