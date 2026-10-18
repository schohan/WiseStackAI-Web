# Access: Model matcher

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `modelMatcher.read` | Tenant member | List and read matches, preview | `model-matcher-http.ts` via `requirePermission` |
| `modelMatcher.run` | Tenant member | Start a run, judge, set a winner | `model-matcher-http.ts` via `requirePermission` |
| `enableModelMatcher` | Organization | All matcher routes | Feature flag. Off hides the workflow. |
| Superadmin | Superadmin | Platform Ops job list | `/api/admin/ops/model-matcher-jobs` |
