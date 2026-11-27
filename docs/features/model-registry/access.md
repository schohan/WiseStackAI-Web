# Access: Model registry

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `model.browse` | Authenticated users | Catalog read, search, compare | Tenant and public catalog routes |
| `model.manage` | Superadmin | Create, update, deprecate providers and live models | Admin model and provider routes |
| `requireSuperadminOrNotFound` | Superadmin | Staged list, promote, demote, bulk promote | `apps/control-plane/src/pages/api/admin/registry/staged-models/` |
| `requireSuperadmin` | Superadmin | Staged compliance patch | `apps/control-plane/src/pages/api/admin/registry/staged-models/[stagedModelId]/compliance.ts` |

The catalog is global. It is not scoped to an organization.
