# WiseStackAI — C4 Level 1: System Context

The system context diagram shows WiseStackAI as a whole and the people and external systems it interacts with. This is the highest zoom level — a single box for the entire platform.

**Source documents:** [system-use-cases.md](../00-product/system-use-cases.md), [user-stories-by-module.md](../00-product/user-stories-by-module.md), [personas.md](../00-product/personas.md). Evaluation boundary: [05-eval-pipeline.md](./05-eval-pipeline.md).

---

## System Context Diagram

```mermaid
C4Context
    title WiseStackAI — System Context

    Person(superadmin, "Superadmin", "WiseStackAI platform operator. Provisions tenants, manages global registry, monitors health.")
    Person(orgadmin, "Org Admin", "Customer org administrator. Manages users, teams, billing, policies.")
    Person(engineer, "AI/ML Engineer", "Hands-on user. Defines scenarios, model selections models, runs evaluations, uploads datasets.")
    Person(leader, "Engineering Leader", "CTO / VP Eng. Reviews dashboards, approves final model recommendations, exports reports.")
    Person(platformlead, "Platform Lead", "Configures guardrails, compliance policies, drift/new-model watches.")
    Person(finance, "Finance User", "Views TCO dashboards, cost analytics, spend forecasts.")

    System(wisestackai, "WiseStackAI Platform", "Vendor-neutral decision intelligence platform for scenario-based AI infrastructure evaluation, selection, and monitoring.")

    System_Ext(aiproviders, "AI Provider APIs", "OpenAI, Anthropic, Google, Meta, Mistral, Cohere, AWS Bedrock, Azure OpenAI — model inference endpoints for evaluation runs.")
    System_Ext(stripe, "Stripe", "Payment processing, subscription management, usage-based billing.")
    System_Ext(email, "Email Service", "Transactional email for invites, alerts, and notifications.")
    System_Ext(idp, "Identity Providers", "Google, GitHub, X — OAuth/OIDC for social login. Customer IdPs for SSO/SAML (Enterprise).")
    System_Ext(integrations, "Customer Integrations", "Slack, Jira, webhooks, OTel endpoints — outbound event delivery.")

    Rel(superadmin, wisestackai, "Manages platform, tenants, registry")
    Rel(orgadmin, wisestackai, "Manages org users, billing, settings")
    Rel(engineer, wisestackai, "Defines scenarios, model selections models, uploads datasets, runs evaluations")
    Rel(leader, wisestackai, "Reviews dashboards, approves final model decisions, exports reports")
    Rel(platformlead, wisestackai, "Configures compliance, cost guardrails, watch rules")
    Rel(finance, wisestackai, "Views TCO, forecasts spend, exports cost reports")

    Rel(wisestackai, aiproviders, "Sends evaluation prompts, receives inference results", "HTTPS/REST")
    Rel(wisestackai, stripe, "Creates subscriptions, tracks usage, processes payments", "HTTPS/REST")
    Rel(wisestackai, email, "Sends invites, alerts, digests", "SMTP/API")
    Rel(wisestackai, idp, "Authenticates users via OAuth/OIDC/SAML", "HTTPS")
    Rel(wisestackai, integrations, "Delivers drift alerts, events, reports", "HTTPS/Webhooks")
```

---

## Actors

| Actor | Type | Interaction |
| --- | --- | --- |
| Superadmin | Internal user | Full system access. Provisions tenants, curates model registry, monitors platform health. |
| Org Admin | Customer user | Manages their organization — users, teams, billing, SSO, org-level settings. |
| AI/ML Engineer | Customer user | Primary hands-on user. Defines scenarios, model selections models, uploads golden datasets, runs evaluations. |
| Engineering Leader | Customer user | Read-heavy. Reviews dashboards, approves final model recommendations, exports audit reports. |
| Platform Lead | Customer user | Configures compliance policies, cost guardrails, drift/new-model watches, integrations. |
| Finance User | Customer user | Read-heavy. Views TCO dashboards, forecasts spend, exports financial reports. |

---

## External Systems

| System | Purpose | Protocol | Data Flow Direction |
| --- | --- | --- | --- |
| AI Provider APIs | Execute model evaluations against golden datasets | HTTPS/REST | Outbound (prompts) / Inbound (responses) |
| Stripe | Subscription lifecycle, usage metering, payment processing | HTTPS/REST | Bidirectional (webhooks for events) |
| Email Service | Invite emails, drift alert notifications, scheduled digests | SMTP or API | Outbound |
| Identity Providers | Social login (Google, GitHub, X), enterprise SSO/SAML | HTTPS (OAuth/OIDC/SAML) | Bidirectional (auth flow) |
| Customer Integrations | Slack notifications, Jira ticket creation, webhook delivery, OTel export | HTTPS/Webhooks | Outbound |

---

## Trust Boundaries

```mermaid
graph TB
    subgraph "WiseStackAI Trust Boundary"
        APP[WiseStackAI Platform]
    end

    subgraph "Customer Network"
        USERS[Customer Users]
        IDP_CUST[Customer IdP]
        SLACK[Slack / Jira]
        OTEL[OTel Endpoint]
    end

    subgraph "Third-Party Services"
        AI[AI Provider APIs]
        STRIPE[Stripe]
        EMAIL[Email Service]
        IDP_SOCIAL[Social OAuth Providers]
    end

    USERS --> APP
    APP --> IDP_CUST
    APP --> SLACK
    APP --> OTEL
    APP --> AI
    APP --> STRIPE
    APP --> EMAIL
    APP --> IDP_SOCIAL
```

All communication across trust boundaries uses TLS. API keys and secrets are stored in a vault, never in code or client-side storage. Customer data is isolated per organization at the application layer (shared database, strict `organizationId` scoping).
