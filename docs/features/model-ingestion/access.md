# Access: Model ingestion

Every route below requires an authenticated session and the superadmin role. There is no separate ingestion permission in the RBAC catalog.

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `requireSuperadmin` | Superadmin | Source management, job management | `src/pages/api/admin/provider-connections/`, `src/pages/api/admin/ops/registry-refresh-jobs/`, `src/pages/api/admin/jobs/` |
| `requireSuperadminOrNotFound` | Superadmin | Staged promote (list, promote, demote, bulk) | `src/pages/api/admin/registry/staged-models/` |
| `requireSuperadmin` | Superadmin | Staged compliance patch | `src/pages/api/admin/registry/staged-models/[stagedModelId]/compliance.ts` |
