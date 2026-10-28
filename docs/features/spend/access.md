# Access: Spend

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| Org membership | Any member of the org | Own execution lines | `resolveTenantContext` on `GET /api/orgs/:orgId/spend/executions`. Without `billing.view`, `createdBy` is forced to the caller. |
| `billing.view` | Org admin, viewer, superadmin | Org credit report and any member's lines | `requirePermission` on `GET /api/orgs/:orgId/spend` and on the executions route when the caller may choose `createdBy` |
| Superadmin | Superadmin | Any org's credits, cross-org ranking, provider dollars | `requireSuperadmin` on `/api/admin/spend/organizations`, `/api/admin/spend/organizations/:orgId`, and `/api/admin/spend/providers` |

`GET /api/orgs/:orgId/billing/spend` and `GET /api/admin/billing/:orgId/spend` still call the same report so older clients keep working. Provider routes are not in the customer-service agent catalog. The agent tool `get_credit_spend` calls `GET /api/orgs/:orgId/spend`.
