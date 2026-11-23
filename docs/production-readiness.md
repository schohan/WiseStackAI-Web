# Production readiness

Review of the application checkout on November 23, 2026. Use this alongside the [feature inventory](application-features.md) and the [Execution Plane runbook](../src-api/services/execution-plane/docs/runbook.md).

## Before starting deployment implementation

1. **Agree on the first release surface.** Record which providers and workflows will be enabled, which are gated by plan or role, and which will stay disabled at launch. Include live billing, synthesis, Model Matcher, drift, governance, and external agent access. Review public claims against that list.
2. **Establish a green web and cross-service release gate.** The checked-in CI workflow covers Python lint, formatting, and tests. Add web type checking, the production build, Vitest, and Playwright smoke tests. Fix the schema checksum mismatch and verify changes against both services before updating the manifest. Decide whether the mock-isolation rule should exempt test files or whether the tests should move, and keep the rule enforced for runtime code. Run the compatibility checks in CI. See [web scripts](../package.json), [Python CI](../.github/workflows/python-api.yml), and [contracts](../contracts/README.md).
3. **Define the runtime and recovery plan.** Choose hosting and a release artifact for each service. Pin runtimes and document production secrets, service URLs, OAuth redirects, and billing webhook configuration. Add a low-information Control Plane liveness endpoint and a readiness check for MongoDB. The existing `/api/admin/health` requires superadmin access. Assign an owner for registry refresh scheduling and maintenance and prove they behave as expected during a restart or when web replicas overlap. See [infrastructure](02-architecture/04-infrastructure.md).
4. **Define the staging acceptance criteria.** Require a production-like environment and a written pass/fail checklist with owners. Include tenant and role boundaries, golden dataset generation and commit, live evaluation and match runs for launch providers, and at least one provider failure or cancellation. If live billing is in scope, cover checkout, webhook delivery and retries, and credit reconciliation. Include audit events and account deletion in the checks.

## Before production cutover

- Rehearse migrations, backup restoration, and rollback across MongoDB and the Execution Plane job store. Document how to handle queued and in-flight jobs and confirm recovery objectives with the service owners.
- Capture staging evidence for the acceptance checklist. Verify public login and recovery paths, usage and spend limits, accessibility of the main journeys, and customer-facing support contacts.
- Alert on request errors, dependency readiness, stuck jobs, provider failures, and billing webhook retries. Use run IDs to correlate activity across both planes and check that logs exclude secrets and sensitive dataset content.
- Assign a cutover owner, an incident contact, and explicit rollback conditions. Record the tested web artifact and Execution Plane image together.

## Observed release-check findings

- The web build completed and 26 focused tests passed across workspace navigation, dataset rendering, synthesis contracts and draft mapping, and registry promotion. The full Vitest run was inconclusive because the sandbox denied local listeners used by MongoDB and the mock server. Browser and live-provider workflows still need staging verification.

- The checksum manifest disagrees with the evaluation request schema and both golden synthesis status/result schemas in this checkout.
- The mock-isolation command reports imports in source-tree test files.
- The web build emits an Astro warning that `getStaticPaths()` is ignored on the dynamic blog route. Include published article URLs in staging smoke tests.
