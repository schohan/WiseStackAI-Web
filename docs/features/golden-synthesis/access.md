# Access: Golden synthesis

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `dataset.create` | Tenant member | Upload, start, commit, cancel | Synthesis routes |
| `dataset.read` | Tenant member | Poll job status | Synthesis routes |
| Superadmin | Superadmin | Platform Ops list, detail, cancel | `/api/admin/ops/synthesis-jobs` |
