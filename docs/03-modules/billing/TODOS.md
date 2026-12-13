# TODOS

## Billing

### Reprice worker-time allowances from measured sample duration

**What:** After the pilot org has real runs, decide whether to charge for worker time, using measured worker time per sample. Launch does not bill it.

**Why:** A $0.002-per-sample rate was considered and rejected for launch because it is unmeasured and it would make the receipt diverge from OpenRouter’s generation cost × 1.20. A large cheap-model eval can still use worker time that is not on the bill. The plan price and the workspace spend cap are the only brakes until this is priced.

**Context:** Decided in the 2026-10-21 production pricing review. Inference billing does not depend on this. The pilot org (`billing.usage_v2` on for one org, balance reset to the new stipend) must have real runs first. Start from the worker's per-sample timing (benchmark result latency and job start/finish times in `jobQueue`), compare it to the $0.002 overage, and update the allowance constants in the same quote function the receipt uses. Do not change the 20% inference fee as part of this work. The plan file is `docs/2026-10-21-production-pricing.md`.

**Effort:** M
**Priority:** P2
**Depends on:** Pilot org has real runs on `billing.usage_v2`
