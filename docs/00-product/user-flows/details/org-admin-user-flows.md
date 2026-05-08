# Org Admin User Flows

End-to-end journeys for the **Org Admin** (Organization Administrator). This persona manages the organization within WiseStackAI: onboarding, users, roles, teams, billing, SSO, and audit. Team flows (create team, invite members, accept/reject invitations) are included here and in the AI/ML Engineer flows where engineers participate.

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md).

---

## 1. Organization Onboarding

### Flow 1.1: Onboard Organization and Invite First Team

**Trigger:** Org Admin has received invite from Superadmin or self-registered.  
**Outcome:** Organization is active; team members can log in with the right roles.

```mermaid
flowchart TD
    A[Org Admin logs in] --> B[Complete organization profile]
    B --> B1[Name, industry, size]
    B --> B2[Default preferences, timezone]
    B1 --> C[Create first team]
    B2 --> C
    C --> D[Invite users via email]
    D --> E[Assign roles: Engineer, Leader, Viewer]
    E --> F[Invited users receive email]
    F --> G[Users accept and create accounts]
    G --> H[Organization active; team can use platform]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Log in (invite or self-serve) | Login / onboarding |
| 2 | Complete org profile | Settings → Organization |
| 3 | Create team(s) | Teams → Create team |
| 4 | Invite users, assign roles | User management / Invite |
| 5 | Users accept invites | Email → Accept flow |

**Alternatives:** User already has WiseStackAI account → added to org without re-registration. Invite expires → Org Admin re-sends.

---

## 2. User and Role Management

### Flow 2.1: Invite User and Assign Role

**Trigger:** New team member or role change.  
**Outcome:** User has correct org access and role; change is logged.

```mermaid
flowchart TD
    A[Org Admin opens User Management] --> B[Click Invite User]
    B --> C[Enter email and assign role]
    C --> C1[Engineer: run evals, create presets]
    C --> C2[Leader: read-only, approve recommendations]
    C --> C3[Viewer: read-only]
    C1 --> D[Assign to one or more teams]
    C2 --> D
    C3 --> D
    D --> E[Send invite]
    E --> F[User accepts and gains scoped access]
    F --> G[Audit log updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open user management | Settings → Users |
| 2 | Invite user, choose role | Invite modal |
| 3 | Assign teams | Team checkboxes |
| 4 | Send | Confirm |
| 5 | User accepts | Invitee flow |

---

### Flow 2.2: Change User Role or Reassign Teams

**Trigger:** Role or team change required.  
**Outcome:** User’s permissions and team membership are updated; history preserved.

```mermaid
flowchart TD
    A[Org Admin opens User Management] --> B[Select user]
    B --> C{Action?}
    C -->|Change role| D[Select new role and save]
    C -->|Reassign teams| E[Update team membership and save]
    C -->|Deactivate| F[Deactivate user; preserve data]
    D --> G[Permissions updated immediately]
    E --> G
    F --> H[User loses access; presets/evaluations stay]
    G --> I[Audit log updated]
    H --> I
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open user list, select user | Settings → Users |
| 2 | Edit role or teams | User detail / Edit |
| 3 | Save | Confirm |
| 4 | Deactivate if needed | Deactivate (with reason) |

---

## 3. Team Flows

### Flow 3.1: Create a Team

**Trigger:** New project or group that needs its own workspace.  
**Outcome:** New team exists; Org Admin can add members and assign projects.

```mermaid
flowchart TD
    A[Org Admin opens Teams] --> B[Click Create Team]
    B --> C[Enter team name and description]
    C --> D[Optionally set default preset or project]
    D --> E[Save team]
    E --> F[Team appears in list]
    F --> G[Add members or send invites]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Teams | Settings → Teams (or Teams in nav) |
| 2 | Create team | Create team button |
| 3 | Name, description, defaults | Form |
| 4 | Save | Submit |
| 5 | Add members | Team detail → Members |

---

### Flow 3.2: Invite User to Join a Team

**Trigger:** Need to add a user to a specific team.  
**Outcome:** Invitee receives invitation; can accept or reject.

```mermaid
flowchart TD
    A[Org Admin or Team lead opens team] --> B[Click Invite to team]
    B --> C[Enter email or select existing org user]
    C --> D[Assign role within team if applicable]
    D --> E[Send invitation]
    E --> F[Invitee receives email / in-app notification]
    F --> G[Invitee accepts or rejects]
    G --> G1[Accept: added to team]
    G --> G2[Reject: invitation closed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open team | Teams → [Team name] |
| 2 | Invite to team | Invite to team |
| 3 | Email or select user, role | Modal |
| 4 | Send | Confirm |
| 5 | Invitee sees invite | Email / Notifications |

---

### Flow 3.3: Accept an Invitation to Join a Team (User)

**Trigger:** User receives team invitation.  
**Outcome:** User joins team and gains access to that team’s workspace.

```mermaid
flowchart TD
    A[User receives team invitation] --> B[Email or in-app notification]
    B --> C[Open invitation link or Notifications]
    C --> D[View team name and inviter]
    D --> E{Accept or Reject?}
    E -->|Accept| F[Confirm join]
    E -->|Reject| G[Confirm decline; optional reason]
    F --> H[User added to team]
    H --> I[User sees team in switcher/dashboard]
    G --> J[Invitation closed; inviter notified]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Receive invite | Email / Notifications |
| 2 | Open link or notification | In-app or email link |
| 3 | Accept or reject | Invitation screen |
| 4 | If accept: join team | Confirm → Team list |
| 5 | If reject: decline | Confirm → Inviter notified |

---

### Flow 3.4: Reject an Invitation to Join a Team (User)

**Trigger:** User does not want to join the team.  
**Outcome:** Invitation is closed; inviter can see status.

```mermaid
flowchart TD
    A[User opens team invitation] --> B[View team and inviter]
    B --> C[Click Reject or Decline]
    C --> D[Optional: reason for declining]
    D --> E[Confirm reject]
    E --> F[Invitation marked rejected]
    F --> G[Inviter sees status in pending invites]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open invitation | Email / Notifications |
| 2 | Reject / Decline | Button |
| 3 | Optional reason | Field |
| 4 | Confirm | Modal |
| 5 | Inviter notified | Pending invites list |

---

### Flow 3.5: Remove User from Team

**Trigger:** Person leaves project or org; cleanup.  
**Outcome:** User no longer in team; team artifacts remain for the team.

```mermaid
flowchart TD
    A[Org Admin or Team lead opens team] --> B[Open Members]
    B --> C[Select user to remove]
    C --> D[Click Remove from team]
    D --> E[Confirm removal]
    E --> F[User loses team access]
    F --> G[User's presets/evaluations remain accessible to team per policy]
    G --> H[Audit log updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open team members | Teams → [Team] → Members |
| 2 | Select user, remove | Actions → Remove from team |
| 3 | Confirm | Modal |
| 4 | Access revoked | Background / audit |

---

## 4. Billing and Usage

### Flow 4.1: View Subscription and Usage

**Trigger:** Check tier, usage, or plan for renewal.  
**Outcome:** Org Admin sees current plan and usage against limits.

```mermaid
flowchart TD
    A[Org Admin opens Billing / Subscription] --> B[View current tier and limits]
    B --> C[View usage: evaluations, datasets, seats]
    C --> D[See warnings if approaching limits]
    D --> E[Decide to upgrade, stay, or contact support]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open billing | Settings → Billing / Subscription |
| 2 | Review tier and usage | Dashboard / tables |
| 3 | Act on limits if needed | Upgrade / contact |

---

### Flow 4.2: Upgrade or Change Subscription Tier

**Trigger:** Need more seats, evaluations, or features.  
**Outcome:** Org on new tier; new limits apply.

```mermaid
flowchart TD
    A[Org Admin opens Billing] --> B[Click Change plan / Upgrade]
    B --> C[Select new tier]
    C --> D[Review price and limits]
    D --> E[Confirm and complete payment if required]
    E --> F[System applies new tier]
    F --> G[Usage and features updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open billing | Settings → Billing |
| 2 | Change plan | Upgrade / Change tier |
| 3 | Select tier and confirm | Checkout or form |
| 4 | New limits active | Background |

---

## 5. SSO and Identity (Tier 3)

### Flow 5.1: Configure SSO/SAML Integration

**Trigger:** Organization requires corporate SSO.  
**Outcome:** Users authenticate via IdP; group mapping drives roles.

```mermaid
flowchart TD
    A[Org Admin opens SSO configuration] --> B[Select IdP type: SAML 2.0 or OIDC]
    B --> C[Enter IdP metadata]
    C --> C1[Entity ID, SSO URL, certificate]
    C1 --> D[Map IdP groups to WiseStackAI roles]
    D --> E[Test integration with sample login]
    E --> F{Test passed?}
    F -->|Yes| G[Enable SSO for organization]
    F -->|No| H[Fix diagnostic errors and retry]
    G --> I[Users authenticate via corporate SSO]
    H --> E
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open SSO settings | Settings → SSO / Identity |
| 2 | Choose IdP type, enter metadata | Form |
| 3 | Map groups to roles | Group mapping table |
| 4 | Test login | Test button |
| 5 | Enable SSO | Toggle / Confirm |

**Alternatives:** SSO test fails → show diagnostics. Org Admin can require SSO only or allow SSO + password.

---

## 6. RBAC and Audit (Tier 3)

### Flow 6.1: Configure Role-Based Access Control

**Trigger:** Need custom roles or approval workflows.  
**Outcome:** Access is enforced by role; changes are logged.

```mermaid
flowchart TD
    A[Org Admin opens RBAC / Roles] --> B[Define custom roles if needed]
    B --> B1[e.g. Compliance Reviewer: view compliance, no evals]
    B1 --> C[Assign roles to users or map to SSO groups]
    C --> D[Platform Lead sets approval workflows]
    D --> D1[e.g. model selection > $X/month needs Leader approval]
    D1 --> E[Save policies]
    E --> F[System enforces permissions]
    F --> G[All permission changes in audit trail]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open RBAC | Settings → Roles / Access |
| 2 | Create or edit roles | Role editor |
| 3 | Assign to users/groups | User/group assignment |
| 4 | Configure approval rules | Workflow config (with Platform Lead) |
| 5 | Save | Confirm |

**Alternatives:** User attempts unauthorized action → block with message and option to request access.

---

### Flow 6.2: Review Organization Audit Logs

**Trigger:** Compliance or security review; incident.  
**Outcome:** Org Admin sees who did what and when.

```mermaid
flowchart TD
    A[Org Admin opens Audit Logs] --> B[View chronological log]
    B --> B1[User actions, role changes, config changes]
    B1 --> C[Filter by date, user, action type, team]
    C --> D[Drill into specific event]
    D --> E[Export for compliance if needed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open audit | Settings → Audit log / Governance |
| 2 | Filter and search | Filters / search |
| 3 | Open event detail | Row click |
| 4 | Export | Export button |

---

## 7. Integrations (Tier 3)

### Flow 7.1: Configure Integration Channels

**Trigger:** Connect Slack, Jira, webhooks for the org.  
**Outcome:** Alerts and events flow to the right channels.

```mermaid
flowchart TD
    A[Org Admin or Platform Lead opens Integrations] --> B[Select channel type]
    B --> B1[Slack: drift alerts, digests]
    B --> B2[Jira: create tickets from alerts]
    B --> B3[Webhooks: custom endpoint]
    B1 --> C[Enter credentials / URLs]
    B2 --> C
    B3 --> C
    C --> D[Test connection]
    D --> E[Assign events to channel]
    E --> F[Save; events flow to channel]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open integrations | Settings → Integrations |
| 2 | Add Slack / Jira / Webhook | Add integration |
| 3 | Configure and test | Form + Test |
| 4 | Choose events per channel | Event routing |
| 5 | Save | Confirm |

---

## Summary: Org Admin Flows by Area

| Area | Flows |
|------|--------|
| **Onboarding** | 1.1 Onboard organization and invite first team |
| **Users & roles** | 2.1 Invite user and assign role, 2.2 Change role or reassign teams |
| **Teams** | 3.1 Create team, 3.2 Invite user to team, 3.3 Accept team invitation (user), 3.4 Reject team invitation (user), 3.5 Remove user from team |
| **Billing** | 4.1 View subscription and usage, 4.2 Upgrade or change tier |
| **SSO (Tier 3)** | 5.1 Configure SSO/SAML |
| **RBAC & audit (Tier 3)** | 6.1 Configure RBAC, 6.2 Review org audit logs |
| **Integrations (Tier 3)** | 7.1 Configure integration channels |

Team flows 3.2–3.5 are shared with AI/ML Engineers (and other roles) who invite or get invited to teams; the Org Admin retains full control over org structure and membership.
