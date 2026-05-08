# Superadmin User Flows

End-to-end journeys for the **Superadmin** (WiseStackAI Platform Administrator). This persona manages the platform at system level: tenants, global registry, platform health, billing, and support tools including role assumption to act on behalf of customers.

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md).

---

## 1. Tenant & Organization Management

### Flow 1.1: Create New Tenant (Org + Invite Org Admin)

**Trigger:** A new customer is approved for onboarding; superadmin needs to create a tenant and designate the org admin.  
**Outcome:** A new organization (tenant) is created and an invite is sent to the org admin email so they can log in and complete setup.

This flow combines **creating the organization** and **sending an invite to the org admin** in one action: the superadmin enters the org admin email as part of tenant creation, and the system creates the org and either creates an invite for that email (if the user does not yet exist) or adds them as the org owner (if they already have an account).

```mermaid
flowchart TD
    A[Superadmin opens Admin → Tenants] --> B[Click Create new tenant / Create Organization]
    B --> C[Enter tenant details]
    C --> C1[Org name, slug, plan]
    C --> C2[Org Admin email]
    C1 --> D[Submit form]
    C2 --> D
    D --> E[System creates organization]
    E --> E1[Billing account, default team]
    E1 --> F{User exists for email?}
    F -->|Yes| G[Add as org owner / org_admin]
    F -->|No| H[Create invite for Org Admin email]
    G --> I[Org Admin can log in and access org]
    H --> J[Superadmin or system sends invite to email]
    J --> K[Recipient accepts invite and becomes Org Admin]
    I --> L[Tenant ready for use]
    K --> L
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open tenant management | Admin → Tenants |
| 2 | Start create flow | **Create new tenant** or **Create Organization** button |
| 3 | Enter org details | Form: **org name**, **slug**, **plan** (billing tier), optional usage limits |
| 4 | Enter org admin email | **Org Admin email** (invite will be sent to this address) |
| 5 | Submit | System creates org, billing account, default team |
| 6 | System creates invite or membership | If email has no account → invite created; if account exists → added as org owner |
| 7 | Send invite to org admin | Copy invite link from UI and send to customer, or use in-app/email send if available |

**Alternatives:** Organization already exists (duplicate slug) → error. Billing tier requires approval → org created in pending state. If org admin email already has an account → user is added as org owner without an invite.

---

### Flow 1.2: Manage Tenant from Detail Page (Add / Edit / Activate / Deactivate / Add Credits)

**Trigger:** Superadmin needs to manage a specific tenant from the tenant detail page.  
**Outcome:** Tenant is updated (edit metadata, plan, status) or credits are added; all actions are audited.

**Screen:** `app/admin/tenants/<id>` (tenant detail page).

```mermaid
flowchart TD
    A[Superadmin opens tenant detail] --> B[View org name, slug, status, plan, billing, usage]
    B --> C{Action?}
    C -->|Edit| D[Update name, settings, or plan via form]
    C -->|Activate| E[Click Activate; confirm]
    C -->|Deactivate/Suspend| F[Click Suspend; enter reason; confirm]
    C -->|Add credits| G[Enter credit amount and reason; submit]
    D --> H[PUT org or billing; refresh]
    E --> I[PUT activate; refresh]
    F --> I
    G --> J[Admin add-credits API; balance updated]
    H --> K[Audit log updated]
    I --> K
    J --> K
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open tenant detail | Admin → Tenants → [Org] |
| 2 | View current status, plan, billing, usage | Tenant detail page |
| 3 | Edit: update name, settings, or plan | Edit form / modal |
| 4 | Activate or Suspend | Action buttons; confirm modal for suspend |
| 5 | Add credits | Add-credits form (amount, optional reason); submit |
| 6 | Confirm and refresh | Detail refreshes; audit trail updated |

**Alternatives:** Suspend requires reason (mandatory). Add-credits may be gated by policy (e.g. max per transaction). All actions recorded in governance audit trail.

---

### Flow 1.3: Suspend or Deactivate a Tenant

**Trigger:** Customer churns, contract ends, or compliance/abuse issue.  
**Outcome:** Tenant is suspended or deactivated; access is revoked while data is retained per policy.

```mermaid
flowchart TD
    A[Superadmin opens tenant list] --> B[Select organization]
    B --> C[Choose Suspend or Deactivate]
    C --> D{Action type?}
    D -->|Suspend| E[Set suspension reason and duration]
    D -->|Deactivate| F[Confirm deactivation and data retention]
    E --> G[System revokes access for all org users]
    F --> G
    G --> H[Optional: notify Org Admin]
    H --> I[Audit log updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open tenant details | Admin → Tenants → [Org] |
| 2 | Choose Suspend or Deactivate | Actions menu |
| 3 | Enter reason / confirm | Modal |
| 4 | System revokes access | Background |
| 5 | Audit trail updated | Governance audit log |

---

## 2. Global Model Registry

### Flow 2.1: Add or Update Provider/Model in Global Registry

**Trigger:** New provider or model launch; pricing or metadata change.  
**Outcome:** All customer organizations see the new or updated model data.

```mermaid
flowchart TD
    A[Superadmin opens Global Model Registry] --> B[Add provider or select existing]
    B --> C[Enter or update metadata]
    C --> C1[Pricing: input/output tokens]
    C --> C2[Capabilities, context window]
    C --> C3[Benchmarks: MMLU, HumanEval, etc.]
    C --> C4[Deployment options, compliance metadata]
    C1 --> D[Set refresh schedule]
    C2 --> D
    C3 --> D
    C4 --> D
    D --> E[Publish update]
    E --> F[All tenants see new/updated data]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open registry | Admin → Global Model Registry |
| 2 | Add provider/model or edit existing | Form / table |
| 3 | Enter pricing, capabilities, benchmarks, compliance | Metadata form |
| 4 | Set manual or automated refresh | Config |
| 5 | Publish | Publish button |

**Alternatives:** Automated scrape detects pricing change → flag for Superadmin review before publish. Model deprecated → mark deprecated; system triggers drift alerts for affected customers.

---

## 3. Platform Health & Monitoring

### Flow 3.1: Monitor Platform Health and Resolve Issues

**Trigger:** Routine check or alert; anomaly detected.  
**Outcome:** Platform issues are identified and resolved; impact to customers is minimized.

```mermaid
flowchart TD
    A[Superadmin opens System Health Dashboard] --> B[View uptime, API latency, error rates, active tenants]
    B --> C{Anomaly detected?}
    C -->|No| D[Continue monitoring]
    C -->|Yes| E[Drill into affected tenant or service]
    E --> F[Identify root cause]
    F --> G[Take corrective action]
    G --> G1[Restart service]
    G --> G2[Scale resources]
    G --> G3[Notify affected customers]
    G1 --> H[Verify resolution]
    G2 --> H
    G3 --> H
    H --> I[Log in audit trail]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open health dashboard | Admin → Platform Health |
| 2 | Review metrics and alerts | Dashboard widgets |
| 3 | Drill into tenant or service | Links / filters |
| 4 | Apply fix or escalate | Runbooks / actions |
| 5 | Confirm resolution | Dashboard / logs |

**Alternatives:** Automated alerting notifies Superadmin before manual check. Maintenance window → schedule and notify customers.

---

## 4. Billing and Subscriptions

### Flow 4.1: Manage Billing and Subscriptions Across Organizations

**Trigger:** Need to review usage, change tier, or resolve billing dispute.  
**Outcome:** All organizations are on correct tiers with accurate billing.

```mermaid
flowchart TD
    A[Superadmin opens Billing Dashboard] --> B[View all organizations]
    B --> C[Review usage vs tier limits]
    C --> C1[Evaluations run, datasets, seats]
    C1 --> D{Action needed?}
    D -->|Upgrade/Downgrade| E[Change tier for organization]
    D -->|Dispute/Overage| F[Resolve billing issue]
    D -->|None| G[Done]
    E --> H[System applies new limits]
    F --> H
    H --> I[Audit log updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open billing dashboard | Admin → Billing |
| 2 | Filter by org, tier, or usage | Table / filters |
| 3 | Change tier or resolve dispute | Org detail / actions |
| 4 | Confirm and save | Modal |
| 5 | Usage/limits enforced | Background |

**Alternatives:** Org exceeds usage limits → soft (warning) or hard (feature gating) enforcement.

---

## 5. Assume Role / Impersonate Tenant (Support)

### Flow 5.1: Assume Role to View or Manage Content on Behalf of a Tenant

**Trigger:** Support escalation or need to reproduce issue in customer context.  
**Outcome:** Superadmin operates inside the tenant as a chosen role; all actions are audited.

```mermaid
flowchart TD
    A[Superadmin opens Support / Impersonation] --> B[Select organization]
    B --> C[Select user or role to assume]
    C --> D[Enter reason for impersonation]
    D --> E[System creates audit log entry]
    E --> F[Superadmin is now in tenant context]
    F --> G[View or manage as Org Admin / Engineer / etc.]
    G --> G1[View presets, evaluations, teams]
    G --> G2[Reproduce issue]
    G --> G3[Apply one-off fix if policy allows]
    G1 --> H[Exit impersonation]
    G2 --> H
    G3 --> H
    H --> I[Audit log: session end and actions taken]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open impersonation tool | Admin → Support → Assume role |
| 2 | Select org and user/role | Dropdowns |
| 3 | Enter reason (required) | Text field |
| 4 | Start session | Confirm |
| 5 | Work inside tenant | Tenant UI with banner “Impersonating …” |
| 6 | Exit impersonation | Banner → Exit |

**Alternatives:** Policy may restrict which roles can be assumed or which actions are allowed (e.g. view-only). All actions during session are immutable in audit trail.

---

### Flow 5.2: View Tenant Content and Diagnostics (Read-Only Assume)

**Trigger:** Diagnose issue or verify configuration without making changes.  
**Outcome:** Superadmin sees tenant’s presets, evaluations, and config in context; no edits.

```mermaid
flowchart TD
    A[Superadmin starts read-only impersonation] --> B[Select org and role with read access]
    B --> C[Enter reason and start session]
    C --> D[View tenant dashboard, presets, evaluations]
    D --> E[Review config, compliance, drift state]
    E --> F[Export or copy diagnostics if needed]
    F --> G[Exit session]
    G --> H[Audit: read-only session logged]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Assume role (read-only) | Support → Assume role → Read-only |
| 2 | Navigate tenant UI | Same as tenant user |
| 3 | Review content and diagnostics | Dashboards, presets, evaluations |
| 4 | Exit and log | Exit impersonation |

---

## 6. Tenant Audit Data

### Flow 6.1: View Audit Data for Tenants

**Trigger:** Compliance review, support investigation, or platform oversight.  
**Outcome:** Superadmin sees a chronological audit log of tenant (and optionally system) actions; can filter by tenant, date, action type, or actor.

```mermaid
flowchart TD
    A[Superadmin opens Audit from sidebar] --> B[View audit list / dashboard]
    B --> C[Filter by tenant, date range, action type, actor]
    C --> D[Browse chronological log]
    D --> E[Drill into event for before/after or context]
    E --> F[Export for compliance if needed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open audit | Admin → Audit (sidebar, after Tenants) |
| 2 | Filter by tenant, date, action, actor | Filters / search |
| 3 | Browse log | Table or timeline |
| 4 | Open event detail | Row click / expand |
| 5 | Export | Export button (optional) |

**Alternatives:** Audit data may be scoped to tenants only or include system-level actions (e.g. superadmin bootstrap, config changes). Retention and export format are policy-dependent.

---

## 7. User Management (System-Level)

### Flow 7.1: Manage System-Level Users and Access

**Trigger:** Onboard or offboard platform operators; rotate access.  
**Outcome:** Only authorized Superadmins have system-level access; changes are audited.

```mermaid
flowchart TD
    A[Superadmin opens System User Management] --> B[View list of Superadmins]
    B --> C{Action?}
    C -->|Invite| D[Invite new Superadmin by email]
    C -->|Revoke| E[Revoke system access for user]
    C -->|Audit| F[View audit log for system actions]
    D --> G[Invitee accepts and gains system access]
    E --> H[User loses platform admin access]
    F --> I[Review who did what]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open system user management | Admin → System Users |
| 2 | Invite, revoke, or audit | Table actions / audit tab |
| 3 | Confirm sensitive actions | Confirm modal |
| 4 | Audit log updated | Governance audit |

---

## Summary: Superadmin Flows by Area

| Area | Flows |
|------|--------|
| **Tenant & org** | 1.1 Create new tenant (org + invite org admin), 1.2 Manage tenant from detail page (edit/activate/deactivate/add credits), 1.3 Suspend/deactivate tenant |
| **Global registry** | 2.1 Add/update provider or model |
| **Platform health** | 3.1 Monitor health and resolve issues |
| **Billing** | 4.1 Manage billing and subscriptions |
| **Support / assume role** | 5.1 Assume role to manage/view on behalf of tenant, 5.2 Read-only assume for diagnostics |
| **Tenant audit** | 6.1 View audit data for tenants |
| **System users** | 7.1 Manage system-level users and access |

All actions are recorded in the platform’s governance audit trail for compliance and support.
