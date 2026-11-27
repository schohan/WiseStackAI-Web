# Access: Model ingestion

Every route below requires an authenticated session and the superadmin role. There is no separate ingestion permission in the RBAC catalog.

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `requireSuperadmin` | Superadmin | Source management, job management | `apps/control-plane/src/pages/api/admin/provider-connections/`, `apps/control-plane/src/pages/api/admin/ops/registry-refresh-jobs/`, `apps/control-plane/src/pages/api/admin/jobs/` |
| `requireSuperadminOrNotFound` | Superadmin | Staged promote (list, promote, demote, bulk) | `apps/control-plane/src/pages/api/admin/registry/staged-models/` |
| `requireSuperadmin` | Superadmin | Staged compliance patch | `apps/control-plane/src/pages/api/admin/registry/staged-models/[stagedModelId]/compliance.ts` |
