# Staging acceptance checklist

Run this in a production-like staging environment before each production cutover. Every row needs an owner and a result. A release ships only when every row passes, or a failure has a written exception signed by the cutover owner.

**Release:** ______ · **Web build:** ______ · **Date:** ______ · **Cutover owner:** ______

| # | Area | Check | Owner | Pass / fail | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Release gate | The web workflow (type check, build, unit, browser smoke, deploy scripts, compose stack) passes on the release commit | | | CI run links |
| 2 | Health | `/api/healthz` returns 200; `/api/readyz` returns 200, and 503 within 5 s when MongoDB is stopped, then recovers | | | |
| 3 | Environment | Web, worker and scheduler (`deploy/compose.yaml`) start with the production variable names and pass `check-env`; no renamed variable is set (startup refuses them) | | | |
| 4 | Tenant isolation | A member of org A cannot read org B's projects, datasets, benchmarks, decisions, notifications or files, by UI or API (`edge-tenant-isolation.spec.ts` plus manual API probes) | | | |
| 5 | Roles | A viewer can't create or run anything; a team member can't approve a decision; a proposer can't approve their own decision | | | |
| 6 | Datasets | Generate a dataset from a document and commit it; batch-upload document images, label one case, and see the unreviewed count fall | | | |
| 7 | Live runs | Run a Quick Compare and a benchmark with each launch provider on live models; results, costs and credits look right | | | |
| 8 | Failure paths | A provider error and a cancelled run each report a clear reason and refund credits; a stuck job is reported in Platform Ops | | | |
| 9 | Decisions | Propose with and without a benchmark; only approvers and the owner are notified; approve as another user; Monitor unlocks | | | |
| 10 | Ownership | Transfer a project; deactivate its owner and confirm it moves to the admin who did it | | | |
| 11 | Billing (if live billing ships) | Checkout, webhook delivery and retry, credit top-up and reconciliation against Stripe | | | |
| 12 | Audit | The actions above appear in the org audit log with the right actor, without secrets or dataset content | | | |
| 13 | Account deletion | Deleting an account removes access and personal data as documented | | | |
| 14 | Files | Case images upload, show, reach a vision model, and expire under the org's retention setting; S3 objects are encrypted | | | |
| 15 | Backup and rollback | `deploy/ops rehearse staging` passes; then restore MongoDB and the uploads from backup into staging (`deploy/ops restore`) and undo it; roll the image back one release; queued and in-flight jobs recover or fail cleanly | | | |

**Exceptions:** list any failed row, why it is accepted, and the follow-up ticket.

**Sign-off:** cutover owner ______ · incident contact ______ · rollback conditions ______
