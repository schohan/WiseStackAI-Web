# Access: Drift

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `drift.view` | Tenant member | List and read alerts | Alert routes |
| `drift.configure` | Tenant member | Alert actions that change monitoring, re-evaluate | Alert routes. Re-evaluate also requires `evaluation.run`. |
| `org.manage` | Org admin | Read and update drift config | `/api/orgs/:orgId/drift/config` |
| `billing.view` or `billing.manage` | Billing roles | See drift credit state inside drift access checks | `drift-access.ts` |
