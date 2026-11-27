# Module: Compliance

## Responsibility

Manages organization-wide HIPAA, GDPR, and SOC2 policies, region/provider restrictions, and the compliance dashboard. EU AI Act support is explicitly out of scope for this foundation.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/compliance` | Get compliance dashboard data (overall posture) |
| GET | `/api/orgs/:orgId/compliance/policies` | List compliance policies for the org |
| POST | `/api/orgs/:orgId/compliance/policies` | Create a new compliance policy |
| GET | `/api/orgs/:orgId/compliance/policies/:policyId` | Get policy details |
| PUT | `/api/orgs/:orgId/compliance/policies/:policyId` | Update a compliance policy |
| DELETE | `/api/orgs/:orgId/compliance/policies/:policyId` | Delete a compliance policy |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `compliancePolicies` | Read/Write | Org-wide compliance rules and data residency settings |
| `stagedModels` | Read | Filtered by compliance policies |
| `providers` | Read | Filtered by data residency and compliance certifications |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Model Registry module | Reads model/provider compliance metadata for filtering |
| Preset module | Compliance policies auto-filter models during preset matching |
| Drift module | Compliance changes in providers trigger drift alerts |
| Audit module | Logs all compliance policy changes |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `compliance.configure` | Create, update, delete compliance policies |
| `compliance.view` | View compliance dashboard and policies |

## Invariants

- Compliance policies are scoped to `organizationId`; every repository query includes the tenant key.
- Once a compliance policy is active, all subsequent evaluations, presets, and recommendations across the organization automatically exclude non-compliant models.
- Engineers can see that models were excluded for compliance reasons but cannot override the filter without `compliance.configure` permission.
- Data residency settings are hard constraints — no override mechanism.
- Missing provider, region, or certification metadata produces `manual_review` and is excluded from automated candidates.
- Audit logs are append-only through the application API.
- If a provider changes compliance certifications (detected via drift), affected policies are flagged for review.
- Compliance is a Tier 3 (Enterprise) feature — gated by `enableCompliancePolicies` and `enableComplianceDashboard` feature flags.

## Document Structure

```
{
  _id, organizationId,
  name, description,
  type: "regulatory" | "data_residency" | "provider_restriction" | "custom",
  rules: {
    requiredCertifications: [],
    allowedRegions: [],
    blockedProviders: [],
    customRules: []
  },
  status: "active" | "inactive",
  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/compliance/compliance.schema.ts` | Interfaces for CompliancePolicy document |
| `apps/control-plane/src/lib/modules/compliance/compliance.repository.ts` | Data access for compliancePolicies collection |
| `apps/control-plane/src/lib/modules/compliance/compliance.service.ts` | Policy CRUD, model filtering, dashboard aggregation |
| `apps/control-plane/src/pages/api/orgs/[orgId]/compliance/index.ts` | GET dashboard data |
| `apps/control-plane/src/pages/api/orgs/[orgId]/compliance/policies/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/compliance/policies/[policyId].ts` | GET/PUT/DELETE |

## Application Use Cases

- **UC-3.1:** Configure Compliance Policies
- **UC-3.2:** View Compliance Dashboard
- **UC-3.5:** Configure Data Residency Filtering
