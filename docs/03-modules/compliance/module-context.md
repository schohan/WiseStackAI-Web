# Module: Compliance

## Responsibility

Manages organization-wide compliance policies (HIPAA, GDPR, SOC2, EU AI Act), data residency filtering, and the compliance dashboard — automatically excluding non-compliant models from evaluations and recommendations.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/compliance` | Get compliance dashboard data (overall posture) |
| GET | `/api/orgs/:orgId/compliance/policies` | List compliance policies for the org |
| POST | `/api/orgs/:orgId/compliance/policies` | Create a new compliance policy |
| GET | `/api/orgs/:orgId/compliance/policies/:policyId` | Get policy details |
| PUT | `/api/orgs/:orgId/compliance/policies/:policyId` | Update a compliance policy |
| DELETE | `/api/orgs/:orgId/compliance/policies/:policyId` | Delete a compliance policy |
| GET | `/api/orgs/:orgId/compliance/residency` | Get data residency map (where each provider processes data) |
| PUT | `/api/orgs/:orgId/compliance/residency` | Set allowed processing regions |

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

- Compliance policies are scoped to `organizationId`.
- Once a compliance policy is active, all subsequent evaluations, presets, and recommendations across the organization automatically exclude non-compliant models.
- Engineers can see that models were excluded for compliance reasons but cannot override the filter without `compliance.configure` permission.
- Data residency settings are hard constraints — no override mechanism.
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
| `src/lib/modules/compliance/compliance.schema.ts` | Interfaces for CompliancePolicy document |
| `src/lib/modules/compliance/compliance.repository.ts` | Data access for compliancePolicies collection |
| `src/lib/modules/compliance/compliance.service.ts` | Policy CRUD, model filtering, dashboard aggregation |
| `src/pages/api/orgs/[orgId]/compliance/index.ts` | GET dashboard data |
| `src/pages/api/orgs/[orgId]/compliance/policies/index.ts` | GET list, POST create |
| `src/pages/api/orgs/[orgId]/compliance/policies/[policyId].ts` | GET/PUT/DELETE |
| `src/pages/api/orgs/[orgId]/compliance/residency.ts` | GET/PUT data residency |

## Application Use Cases

- **UC-3.1:** Configure Compliance Policies
- **UC-3.2:** View Compliance Dashboard
- **UC-3.5:** Configure Data Residency Filtering
