# Phase 3 MVP features discussion
_Exported on 2/22/2026 at 15:10:20 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (1-107) 

---

**Cursor**

I'll implement Task 3.1 — Seed Global Model Registry. Let me start by reading the context files referenced in the task.

Now let me explore the existing codebase structure — specifically the existing seeds and related files.

Let me look at an existing seed file to match the exact pattern.

Good — the `model-registry` directory doesn't exist yet, and I have a clear picture of the seed pattern. Let me now implement all three files.

Now the seed script — this is the largest file with realistic provider and model data.

Now update `run-seeds.ts` to import and include the new seed.

No lint errors. Let me do a quick TypeScript check to make sure everything compiles.

All 7 errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none are in the files I created or modified.

Task 3.1 — Seed Global Model Registry is complete. Here's a summary of what was built:

### Files created

**1. `src/lib/modules/model-registry/model-registry.schema.ts`** — Type definitions:
- `ProviderDocument` — provider shape with name, slug, regions, compliance certs, status
- `ModelDocument` — model shape with pricing, benchmarks, compliance, capabilities, context window, deployment options
- Supporting interfaces: `ModelPricing`, `ModelCompliance`, `ModelBenchmarks`
- Collection name constants: `PROVIDERS_COLLECTION`, `STAGED_MODELS_COLLECTION`

**2. `src/lib/db/seeds/005-model-registry.ts`** — Seed script:
- **8 providers:** OpenAI, Anthropic, Google (Gemini), Meta (Llama), Mistral AI, Cohere, AWS Bedrock, Azure OpenAI
- **17 models** with realistic data:
  - OpenAI: GPT-4o, GPT-4o Mini, o1
  - Anthropic: Claude 3.5 Sonnet, Claude 3.5 Haiku, Claude 3 Opus
  - Google: Gemini 2.0 Flash, Gemini 1.5 Pro
  - Meta: Llama 3.1 405B, 70B, 8B
  - Mistral: Large, Medium (deprecated), Small
  - Cohere: Command R+, Command R
- Each model includes approximate real-world pricing, context windows, MMLU/HumanEval benchmarks, compliance flags, and deployment options
- Idempotent — checks by `slug` (providers) and `identifier + providerId` (models) before inserting

### File modified

**3. `src/lib/db/run-seeds.ts`** — Added import and registration for `seed005ModelRegistry`

### Verification checklist
- Run seed → 8 providers and 17 models will be inserted
- Each model has pricing, capabilities, and benchmark data
- Run again → no duplicates (idempotent via `_seeds` version tracking + per-record checks)
- Zero TypeScript errors introduced

