# Tier 3: Enterprise Governance Plan

> **Canonical spec** for this tier. Single source of truth — edit here. See [README.md](README.md) for index.

**Problems solved:** **P3** (Compliance and governance risk) and **P5** (Fragmented tooling and tribal knowledge), per [PRD §5](../../00_-requirements/product-requirements-document.md).

**Why users will pay:** Compliance is not optional in enterprise. HIPAA, GDPR, SOC2, EU AI Act — this is where legal blocks deals, security teams delay launches, and procurement stalls vendor onboarding. Budget comes from **risk mitigation** (not engineering discretionary spend), and fines can reach **7% of global annual turnover**. This tier justifies six-figure deals because it is the "board-level justification" feature set.

**Primary personas:** Engineering Leader (audit reports), Platform Lead (compliance policies), Org Admin (RBAC, SSO)

**Revenue:** Highest ACV. Buyer = CTO + Security + Procurement.

> "This is your 'board-level justification' feature." — ChatGPT research

**Prerequisite:** All Tier 1 and Tier 2 use cases are available (including purchase/upgrade UC-P.1–UC-P.5). Tier 3 adds enterprise governance on top of the Platform/FinOps and purchase capabilities.

---

### UC-3.1: Configure Compliance Policies

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Set organization-wide compliance requirements so non-compliant models are automatically filtered before any team runs an evaluation |
| **Problems addressed** | P3 (Compliance risk — eliminates 60-80% of non-compliant options automatically) |
| **Preconditions** | Organization has defined its regulatory requirements. |
| **Main flow** | 1. Platform Lead navigates to compliance configuration. 2. Selects applicable regulatory frameworks: HIPAA, GDPR, SOC2, EU AI Act, NIST AI RMF, and/or custom requirements. 3. Sets data residency requirements (e.g., "data must be processed in EU only"). 4. Defines provider restrictions (e.g., "no providers that use customer data for training"). 5. Saves the compliance policy. 6. All subsequent evaluations, presets, and recommendations across the organization automatically exclude non-compliant options. |
| **Postconditions** | Compliance policy is enforced organization-wide. Engineers only see compliant options unless they explicitly request an exception. |
| **Alternatives** | No models pass all compliance filters → system shows nearest matches with specific gaps highlighted. Policy conflicts with existing presets → system flags affected presets for review. |

---

### UC-3.2: View Compliance Dashboard

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead, Engineering Leader |
| **Goal** | Monitor the compliance posture of all active AI deployments across the organization to prevent compliance leakage |
| **Problems addressed** | P3 (Compliance risk — catches compliance leakage before it becomes a regulatory issue) |
| **Preconditions** | Compliance policies are configured. Teams have active model selections. |
| **Main flow** | 1. User opens the compliance dashboard. 2. Views org-wide compliance status: all active model selections mapped to applicable regulations, compliance score per team/project, data residency map showing where data is processed, and flagged items (e.g., model's compliance certification expired, provider updated terms). 3. Drills into any flagged item to see the specific compliance gap. 4. Initiates remediation (re-evaluate, notify team, escalate). |
| **Postconditions** | User has a real-time view of compliance posture. Flagged items are tracked to resolution. |
| **Alternatives** | Provider changes terms of service → system detects via drift monitoring and flags on compliance dashboard. |

---

### UC-3.3: Generate Audit-Ready Reports

| Field | Description |
| --- | --- |
| **Actor** | Engineering Leader, Platform Lead |
| **Goal** | Generate exportable reports that document AI infrastructure decisions for board presentations, regulatory filings, and auditor review |
| **Problems addressed** | P5 (Fragmented tooling — replaces ad-hoc meeting notes with immutable audit trail), P3 (Compliance risk — provides SOC2-evidence-ready documentation) |
| **Preconditions** | Decisions have been made and logged. Compliance policies are configured. |
| **Main flow** | 1. Engineering Leader selects the scope (org-wide, team, project, or specific decision). 2. Chooses report type: **Decision Audit Report** — chronological log of all decisions, who made them, what data was used, and the rationale. **Compliance Conformity Report** — all active deployments mapped to regulatory frameworks with compliance status. **Cost Impact Report** — decisions and their financial impact over time. 3. System generates the report with immutable decision records. 4. User exports as PDF (board-ready) or structured data (auditor-ready). |
| **Postconditions** | Report is exported. Audit trail is preserved. All data in the report is traceable to source. |
| **Alternatives** | Auditor requests a specific time range → user generates a scoped report. Report contains a flagged non-compliance item → prominently displayed with remediation status. |

---

### UC-3.4: Review Governance Audit Trail

| Field | Description |
| --- | --- |
| **Actor** | Engineering Leader, Platform Lead, Org Admin |
| **Goal** | Answer "Who approved this model? What data did it see? Why was this decision made?" for any AI infrastructure decision |
| **Problems addressed** | P5 (Fragmented tooling — immutable audit trail replaces tribal knowledge), P3 (Compliance risk — missing audit trails halt deployments) |
| **Preconditions** | Decisions and configuration changes have been made in the platform. |
| **Main flow** | 1. User opens the governance audit trail. 2. Browses an immutable, chronological log of all actions: model selections and approvals, preset creations and modifications, compliance policy changes, golden dataset uploads and versions, drift alert responses, user role changes and access modifications. 3. Each entry includes: timestamp, actor (who), action (what), context (why — linked to evaluation reports and recommendations), and before/after state (for changes). 4. Searches and filters by date, user, action type, team, or project. |
| **Postconditions** | Complete audit trail is accessible. No entries can be modified or deleted. |
| **Alternatives** | Export the audit trail for external compliance systems. Filter to show only compliance-related actions for regulatory review. |

---

### UC-3.5: Configure Data Residency Filtering

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Ensure all AI model interactions respect geographic data processing requirements (GDPR, regional privacy mandates) |
| **Problems addressed** | P3 (Compliance risk — data residency is a hard constraint for regulated industries) |
| **Preconditions** | Organization has identified data residency requirements. |
| **Main flow** | 1. Platform Lead opens data residency configuration. 2. Sets allowed processing regions (e.g., "EU only," "US + EU," "no China"). 3. System maps each model/provider against their data processing locations. 4. Non-compliant options are automatically excluded from all evaluations and recommendations. 5. Platform Lead views a geographic dashboard showing where each provider processes data. |
| **Postconditions** | Data residency requirements are enforced. Only geographically compliant options are shown to teams. |
| **Alternatives** | Provider doesn't disclose data residency → flagged as "unknown — manual review required." Provider changes data processing location → drift alert fires. |

---

### UC-3.6: Configure SSO/SAML Integration

| Field | Description |
| --- | --- |
| **Actor** | Org Admin |
| **Goal** | Integrate WiseStackAI with the organization's identity provider so users authenticate via corporate SSO |
| **Problems addressed** | P5 (Fragmented tooling — enterprise-grade access management) |
| **Preconditions** | Organization is on the Enterprise tier. IdP is configured (Okta, Azure AD, etc.). |
| **Main flow** | 1. Org Admin navigates to SSO configuration. 2. Selects the IdP type (SAML 2.0, OIDC). 3. Enters IdP metadata (Entity ID, SSO URL, certificate). 4. Maps IdP groups to WiseStackAI roles (e.g., "engineering" group → Engineer role). 5. Tests the integration with a sample login. 6. Enables SSO for the organization. |
| **Postconditions** | All users authenticate via corporate SSO. Role assignment is automated via group mapping. |
| **Alternatives** | SSO test fails → system shows diagnostic errors. Org Admin can require SSO (disable password login) or allow both. |

---

### UC-3.7: Configure Role-Based Access Control

| Field | Description |
| --- | --- |
| **Actor** | Org Admin, Platform Lead |
| **Goal** | Define granular access controls so each user only sees and does what their role permits |
| **Problems addressed** | P3 (Compliance risk — only authorized personnel can approve high-risk deployments), P5 (Fragmented tooling — centralized access management) |
| **Preconditions** | Organization has users and teams. |
| **Main flow** | 1. Org Admin defines custom roles beyond defaults, if needed (e.g., "Compliance Reviewer" — can view compliance dashboards and audit trails, cannot run evaluations). 2. Assigns roles to users or maps roles to SSO groups. 3. Platform Lead sets approval workflows (e.g., "any model selection costing >$X/month requires Engineering Leader approval"). 4. System enforces permissions: Engineers cannot modify compliance policies, Finance Users cannot run evaluations, Viewers have read-only access. |
| **Postconditions** | Access control is enforced. All permission changes are logged in the audit trail. |
| **Alternatives** | User attempts an action outside their role → action blocked with explanation and option to request access from Org Admin. |

---

### UC-3.8: Configure Integration Channels

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead, Org Admin |
| **Goal** | Connect WiseStackAI to the organization's existing tools so alerts, reports, and events flow into established workflows |
| **Problems addressed** | P5 (Fragmented tooling — integrates with existing stack rather than replacing it) |
| **Preconditions** | Organization is on Platform or Enterprise tier. |
| **Main flow** | 1. Platform Lead navigates to integration settings. 2. Configures available integrations: **Slack** — drift alerts and digest notifications to channels. **Jira** — create tickets from drift alerts or compliance flags. **Webhooks** — custom event streaming to any endpoint. **API keys** — programmatic access for CI/CD pipelines. 3. Tests each integration. 4. Assigns which events route to which channel. |
| **Postconditions** | WiseStackAI events flow into the organization's existing tools. |
| **Alternatives** | Integration test fails → system shows diagnostic information. Custom webhook endpoint is unreachable → alerts queued and retried. |

---
