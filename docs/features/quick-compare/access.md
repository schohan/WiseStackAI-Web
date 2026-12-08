# Access: Quick Compare

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `quickCompare.read` | Tenant member | List and read matches, preview | `quick-compare-http.ts` via `requirePermission` |
| `quickCompare.run` | Tenant member | Start a run, judge, set a winner | `quick-compare-http.ts` via `requirePermission` |
| `enableQuickCompare` | Organization | All matcher routes | Feature flag, on for every plan by default. Off hides the workflow. |
| Superadmin | Superadmin | Platform Ops job list | `/api/admin/ops/quick-compare-jobs` |
