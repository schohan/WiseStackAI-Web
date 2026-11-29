# Access: Benchmarks

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `benchmark.run` | Tenant member | Create, enqueue, cancel | Org benchmark routes |
| `benchmark.read` | Tenant member | Detail, results, decision history | Org benchmark routes |
| `benchmark.export` | Tenant member | CSV or JSON export | Export route |
| Superadmin | Superadmin | Platform Ops list, detail, cancel | `/api/admin/ops/eval-runs` |
