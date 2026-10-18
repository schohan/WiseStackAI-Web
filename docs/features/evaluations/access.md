# Access: Evaluations

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `evaluation.run` | Tenant member | Create, enqueue, cancel | Org evaluation routes |
| `evaluation.read` | Tenant member | Detail, results, decision history | Org evaluation routes |
| `evaluation.export` | Tenant member | CSV or JSON export | Export route |
| Superadmin | Superadmin | Platform Ops list, detail, cancel | `/api/admin/ops/eval-runs` |
