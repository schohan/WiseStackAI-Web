# Access: Model scoring

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| Superadmin | Superadmin | Profile read, recompute, manual boost | `/api/admin/scoring/*` |
| `modelMatcher.read` | Tenant member | Preview top N | Tenant preview route, also gated by `enableModelMatcher` |
