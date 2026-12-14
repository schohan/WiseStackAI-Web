# Golden synthesis — product intent

**Stories:** UC-1.12, extends UC-1.6 ([user-stories-by-module.md](user-stories-by-module.md)) · **How it works (routes, permissions, flag, job):** [`docs/features/golden-synthesis.md`](../features/golden-synthesis.md) · **Operator view:** [platform-ops.md](platform-ops.md)

Golden synthesis is the third way to create a golden dataset. Instead of uploading finished rows or copying a sample, an engineer gives source text and the platform drafts input and expected-output rows. A person reviews the drafts; only saved drafts become a dataset, which then works like any other in benchmarks.

---

## Problem

Teams often have domain documents (PDFs, FAQs, policies) but no labeled test set. Writing goldens by hand is slow and holds up benchmarks. Synthesis turns what the team already has into reviewable drafts, while a human still decides what is kept.

---

## Who uses it

| Persona | What they do |
| --- | --- |
| **AI/ML Engineer** | Gives documents or pasted text, starts a draft, reviews and edits rows, saves or cancels |
| **Superadmin** | Watches jobs across tenants in Platform Ops and cancels stuck ones |

---

## Ways to add a dataset

All on a project's Datasets stage.

| Path | When | Result |
| --- | --- | --- |
| Upload | The team has labeled rows (JSON or CSV) | Dataset created at once |
| Sample | Start from a platform sample | An org copy created at once |
| From documents | The team has PDF, txt, md or docx files | Drafts → review → save |
| From contexts | The team can paste themed chunks of text | Drafts → review → save |

The same drafting engine also pre-fills field values from document images (field-extraction datasets), drafts pass/fail criteria from a plain description of a good answer, and drafts a few starter cases from one example prompt. See [datasets, task types and criteria](../02-architecture/08-datasets-and-criteria.md).

---

## The flow

1. Name the dataset (it belongs to the current project).
2. Add documents (one context per file) or context groups (chunks separated by a line containing only `---`).
3. Choose how many drafts per context (default 2, up to 20) and whether to draft expected outputs (default on). The estimated credit cost shows.
4. Generate. Pasted text is scanned for personal data first; if the org requires a clean scan, text with findings is refused.
5. When drafts are ready, review each row (input, expected output, source): edit, drop or keep.
6. Save to create the dataset, or cancel. Cancelling creates nothing and charges nothing.

Drafts are single-turn only.

---

## Job states

```
queued → parsing (documents) → generating → ready_for_review → committed
                                          ↘ failed
                                          ↘ cancelled
```

A finished draft stops at `ready_for_review`; `committed` exists only after the user saves.

---

## Credits

| Unit | Credits |
| --- | --- |
| Each drafted golden | 2 |
| Each source document parsed | 1 |

The estimate uses the requested maximum; the charge uses the drafts actually produced. Credits are taken from the org balance when the user saves, never at start, and not for failed or cancelled jobs. Values: `lib/features/billing/workflows/accounts/credit-costs.ts`.

---

## Not built

- Multi-turn conversation goldens.
- A tenant-facing list of past synthesis jobs (engineers stay in the dataset flow; superadmins use Platform Ops).
- Charging at start.
