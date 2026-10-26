# External agent access

**Status:** Implemented for phases 0–7 (machine auth, catalog, public docs, MCP, discovery documents, DNS scripts, A2A tasks). Phase 8 is the ops checklist and has not been run against a DNS provider or an ANS Registration Authority. Build sequence: [`tasks/agent-access-implementation-plan.md`](../../tasks/agent-access-implementation-plan.md). ANS checklist: [`ans-registration-checklist.md`](ans-registration-checklist.md).

This document is for three readers. Product managers can stop after the scope and the public docs map. Developers own the Control Plane module, the catalog, and auth. System admins own DNS, ANS registration, and the scripts in section 7.

| Reader | Read |
| --- | --- |
| Product | [Scope](#2-product-scope), [Catalog](#5-capability-catalog), [Public docs](#8-public-documentation-site) |
| Developer | [Code home](#3-where-the-code-lives), [Auth](#4-authentication), [Catalog](#5-capability-catalog), [Protocols](#6-how-agents-find-and-call-wisestack) |
| System admin | [Protocols](#6-how-agents-find-and-call-wisestack), [DNS scripts](#7-dns-scripts) |

Related: [02-containers.md](./02-containers.md), [05-eval-pipeline.md](./05-eval-pipeline.md), [api-key implementation status](../03-modules/api-key/implementation-status.md).

---

## 1. What this exposes

External services call WiseStack to find cheaper models, run a model matcher, run an evaluation, and read org billing. The callable surface is one capability catalog. MCP, the public docs, and REST all read that catalog. They do not each keep a private list of operations.

```mermaid
flowchart LR
  client[External agent or service]
  dns[DNS-AID SVCB]
  ans[ANS identity]
  card[A2A Agent Card]
  mcp[MCP Streamable HTTP]
  rest[Org REST routes]
  catalog[Capability catalog]
  svc[Control Plane services]
  ep[Execution Plane]

  client --> dns
  dns --> card
  dns --> mcp
  ans --> card
  client --> mcp
  client --> rest
  client --> card
  mcp --> catalog
  rest --> catalog
  card --> catalog
  catalog --> svc
  svc --> ep
```

- **MCP** is how a client calls a tool.
- **REST** is the same operation over HTTP, on the org routes that already exist.
- **A2A** is how another agent delegates a long-running matcher or evaluation as a task.
- **DNS-AID** is how a client finds the endpoint in DNS.
- **ANS** is how a client trusts that the domain owns that agent.

The Execution Plane stays inference-only. It does not see API keys, orgs, or the product database. See [05-eval-pipeline.md](./05-eval-pipeline.md).

---

## 2. Product scope

| Capability | What the client can do | Billing |
| --- | --- | --- |
| Cheap models | Rank models in a scoring category by the existing score, with optional provider and top-N filters | Read |
| Compare | Side-by-side cost, latency, and compliance for selected models | Read |
| Model matcher | Estimate, start, poll, and record a winner for a prompt bake-off | Estimate, then spend on run |
| Evaluation | Estimate, create, start, poll, and read results | Estimate, then spend on run |
| Org billing | Credit balance, plan and limits, Stripe Customer Portal for invoices | Read, or manage for the portal |

Invoices are the Stripe Customer Portal (`POST /api/orgs/:orgId/billing/portal`). There is no invoice-list route. A `list_invoices` capability waits until `BillingService` can read Stripe invoices. The portal tool returns a URL. It does not scrape the portal.

Platform-superadmin actions (add credits to another org, change another org's plan) stay on `/api/admin/*`. They are not in the catalog, the agent card, or the public docs.

`enableApiAccess` is off on the free plan and on for starter, growth, business, and enterprise (`DEFAULT_FEATURE_FLAGS` in [`organization.schema.ts`](../../src/lib/modules/organization/organization.schema.ts)). A key for an org with the flag off is rejected.

---

## 3. Where the code lives

The server lives in this repo, the Control Plane. It is a module inside the existing Astro process, calling domain services in-process.

| Path | Role |
| --- | --- |
| `src/lib/agent-access/catalog.ts` | The capability list. MCP registration, public reference pages, the agent card, and the DNS capability document all import it. |
| `src/lib/mcp/server.ts` | Registers one MCP tool per catalog entry. |
| `src/lib/mcp/auth.ts` | Turns `Authorization: Bearer wsk_...` into a single-org actor. |
| `src/lib/mcp/tools/` | Thin wrappers. Each tool calls an existing service. |
| `src/pages/api/mcp.ts` | Stateless Streamable HTTP entry. |
| `src/marketing/layouts/DocsLayout.astro` | Public docs shell. |
| `src/marketing/content/docs/` | Guide markdown. |
| `scripts/dns/` | Zone render, publish, and verify. |

Services the tools call, and must not reimplement:

| Tool group | Service |
| --- | --- |
| Cheap models | `ModelScoringService.previewTopN` in `src/lib/features/model-scoring/workflows/scoring/model-scoring.service.ts` |
| Compare | `AnalysisService.compareModels` |
| Model matcher | `ModelMatcherService` in `src/lib/features/model-matcher/workflows/matcher/model-matcher.service.ts` |
| Evaluation | `EvaluationService` in `src/lib/features/evaluations/workflows/runs/evaluation.service.ts` |
| Billing | `BillingService` in `src/lib/features/billing/workflows/accounts/billing.service.ts` |

Tools do not HTTP-loop back into Astro routes, and they do not call the Execution Plane. Matcher and evaluation services already do that.

Transport is `@modelcontextprotocol/sdk` in **stateless** Streamable HTTP mode. Each POST is one JSON-RPC call. `run_model_matcher` and `run_evaluation` return an id. `get_model_matcher` and `get_evaluation` poll. The MCP request does not stay open for the run.

Keep `src/lib/mcp/` and `src/lib/agent-access/` free of Astro types so a later `scripts/mcp-server.ts` process can import them. v1 ships in the Astro process, beside the API layer in [02-containers.md](./02-containers.md).

---

## 4. Authentication

Machine clients send `Authorization: Bearer wsk_<32 hex chars>`. Keys are created with `POST /api/orgs/:orgId/api-keys` and stored as a SHA-256 hash. See [`api-key.schema.ts`](../../src/lib/modules/api-key/api-key.schema.ts).

Today `requireAuth` in [`src/lib/middleware/auth.ts`](../../src/lib/middleware/auth.ts) accepts the bearer key, then `requirePermission` in [`src/lib/middleware/rbac.ts`](../../src/lib/middleware/rbac.ts) checks the **key creator's role**. It does not check `apiKey.permissions`, and it does not require `apiKey.organizationId` to match the org in the URL. That gap is recorded in [api-key implementation status](../03-modules/api-key/implementation-status.md). The public surface cannot ship on it.

Machine auth, used by MCP and by org routes when the caller is an API key:

1. The key is active and unexpired.
2. `enableApiAccess` is on for the key's org.
3. The call is bound to `apiKey.organizationId`. A client-supplied org id that differs is rejected. MCP tools do not take an org id at all.
4. The permission is present on **both** `apiKey.permissions` and the creator's current org role. A key cannot escalate past its creator.
5. Each call writes an audit row (`createAuditEntry`) with the key id. The raw secret is never logged.

Cookie sessions for the web app keep the current `requirePermission` behavior. When `isApiKeyAuth(session)` is true, the extra checks above apply. When it is false, they do not.

---

## 5. Capability catalog

`src/lib/agent-access/catalog.ts` is the source of truth. Each entry has: `id`, summary, permission, `sync` or `poll`, inputs, result fields, errors, MCP tool name, REST method, and REST path. A unit test fails when an entry has no permission, no example, or no REST path.

The org id in REST paths is the key's organization. Callers send `Authorization: Bearer wsk_...`.

| Id | MCP tool | REST | Permission | Service | Completion |
| --- | --- | --- | --- | --- | --- |
| `find-cheap-models` | `find_cheap_models` | `GET /api/orgs/:orgId/model-matcher/preview` | `modelMatcher.read` | `ModelScoringService.previewTopN` | sync |
| `compare-models` | `compare_models` | `POST /api/orgs/:orgId/analysis/compare` | `model.browse` | `AnalysisService.compareModels` | sync |
| `estimate-model-matcher` | `estimate_model_matcher` | `GET /api/orgs/:orgId/model-matcher/estimate` | `modelMatcher.read` | `ModelMatcherService.estimateForCategory` | sync |
| `run-model-matcher` | `run_model_matcher` | `POST /api/orgs/:orgId/model-matcher` | `modelMatcher.run` | `ModelMatcherService.createAndRun` | returns match id (HTTP 202) |
| `get-model-matcher` | `get_model_matcher` | `GET /api/orgs/:orgId/model-matcher/:matchId` | `modelMatcher.read` | `ModelMatcherService.getModelMatcher` | poll |
| `set-model-matcher-winner` | `set_model_matcher_winner` | `POST /api/orgs/:orgId/model-matcher/:matchId/winner` | `modelMatcher.run` | `ModelMatcherService.setWinner` | sync |
| `estimate-evaluation` | `estimate_evaluation` | `GET /api/orgs/:orgId/evaluations/:evaluationId/estimate` | `evaluation.read` | `EvaluationService.getEstimatedCreditCost` | sync |
| `create-evaluation` | `create_evaluation` | `POST /api/orgs/:orgId/evaluations` | `evaluation.run` | `EvaluationService.createEvaluation` | sync (HTTP 201) |
| `run-evaluation` | `run_evaluation` | `POST /api/orgs/:orgId/evaluations/:evaluationId/run` | `evaluation.run` | `EvaluationService.runEvaluation` | returns run id (HTTP 202) |
| `get-evaluation` | `get_evaluation` | `GET /api/orgs/:orgId/evaluations/:evaluationId` | `evaluation.read` | `EvaluationService.getEvaluation` | poll |
| `get-evaluation-results` | `get_evaluation_results` | `GET /api/orgs/:orgId/evaluations/:evaluationId/results` | `evaluation.read` | `EvaluationService.getResults` | sync |
| `get-credits` | `get_credits` | `GET /api/orgs/:orgId/billing/credits` | `billing.view` | `BillingService.getBalance` | sync |
| `get-credit-spend` | `get_credit_spend` | `GET /api/orgs/:orgId/billing/spend` | `billing.view` | `CreditSpendService.summarize` | sync |
| `get-billing-status` | `get_billing_status` | `GET /api/orgs/:orgId/billing` | `billing.view` | `BillingService.getBillingStatus` | sync |
| `open-billing-portal` | `open_billing_portal` | `POST /api/orgs/:orgId/billing/portal` | `billing.manage` | Stripe portal session | sync |

`find_cheap_models` inputs match `previewTopN`: `categoryId` (required), optional `providerSlugs`, optional `topN`. The response includes rank, score, and cost. The caller can stop there or pass `inferenceIds` into `run_model_matcher`.

`run_model_matcher` inputs match `CreateModelMatcherInput`: `presetId`, `categoryId`, `prompt`, optional `context`, `providerSlugs`, `topN`, `inferenceIds`, `teamId`, `projectId`. Poll until status is `completed`, `failed`, or `cancelled`.

`create_evaluation` requires `name`, and unless `draft` is true, a dataset, version, and `modelIds`. `run_evaluation` spends credits. Insufficient credits are a tool error with code `INSUFFICIENT_CREDITS` (HTTP 402 on REST). Estimate tools are how a caller checks first.

A later public `/api/v1/...` alias is a catalog change (an extra path on the entry). Reference pages must not be rewritten by hand to add it.

---

## 6. How agents find and call WiseStack

### MCP

Endpoint: `POST /api/mcp` on the public origin (Streamable HTTP). The handler also accepts the GET and DELETE the MCP spec uses for a session. Stateless mode means no server-side session affinity.

Discovery JSON (served by the app, public, no key):

| URL | Body |
| --- | --- |
| `/.well-known/agent-card.json` | A2A Agent Card v1.0 (`supportedInterfaces`) |
| `/.well-known/agent.json` | Alias of the same card for older clients |
| `/.well-known/wisestack-capabilities.json` | The catalog, serialized. DNS-AID `cap` points here. |

Response `Link` header on the public origin: `</.well-known/agent-card.json>; rel="service-desc"; type="application/json"`.

### A2A

The card is public metadata. The JSON-RPC endpoint requires the same bearer key. Skills match catalog groups: `find-cheap-models`, `run-model-matcher`, `run-evaluation`, `billing`.

Matcher and evaluation map to A2A tasks (`submitted`, `working`, `completed` or `failed`) because those runs already return 202. The task handler calls the same services as the MCP tools. Ship the card with discovery. Add the task endpoint after MCP tools are proven, then add that interface to `supportedInterfaces`.

Security requirement on the card: HTTP bearer (`wsk_` API key).

### DNS-AID

DNS-AID is a naming convention on SVCB, TXT, and TLSA (RFC 9460). It does not replace MCP or A2A. The app serves the capability document. Zone changes are the scripts in section 7.

```text
_wisestack._mcp._agents.example.com.  IN SVCB 1 . alpn="mcp" port="443"
    cap="https://app.example.com/.well-known/wisestack-capabilities.json"
_wisestack._a2a._agents.example.com.  IN SVCB 1 . alpn="a2a" port="443"
    cap="https://app.example.com/.well-known/agent-card.json"
_index._agents.example.com.           IN TXT  "v=aid1; agents=wisestack"
```

`cap-sha256` on the SVCB record is the SHA-256 of the capability document bytes. DNSSEC signs the zone. A TLSA record is optional and matches ANS Silver. Add it after the TLS certificate is stable. v1 does not publish TLSA.

### ANS

ANS v2 (draft-narajala-courtney-ansv2) anchors identity to a domain an Registration Authority has verified with ACME. Discovery stays in DNS-AID.

- ANSName: `ans://v1.0.0.agent.<product-domain>`
- Connection hint:

```text
_ans.agent.example.com. IN TXT "v=ans1; version=v1.0.0; p=mcp,a2a; url=https://app.example.com/.well-known/agent-card.json"
```

Register at Bronze: a public TLS certificate plus the RA identity certificate. Silver adds the TLSA record. Gold (transparency log) waits until the RA issues SCITT receipts. Verifiers check ANS on their side. The request path does not embed an ANS client. Registration is an ops checklist in the implementation plan, after the public hostname is fixed.

---

## 7. DNS scripts

Scripts live in `scripts/dns/` and run with `tsx`, same as `scripts/contracts-check.ts`. They are the only supported way to change these records. Hand-edited zone panels drift from the capability document.

### Files

| File | Role |
| --- | --- |
| `scripts/dns/agent-access.zone.json` | Desired records. Hostnames are `${AGENT_HOST}` placeholders, not a hardcoded production domain. |
| `scripts/dns/render-zone.ts` | Prints a BIND-style snippet and writes `scripts/dns/out/agent-access.zone`. No network. |
| `scripts/dns/publish-zone.ts` | Dry-run unless `--apply`. |
| `scripts/dns/verify-zone.ts` | Live lookup. Admin command, not CI. |
| `scripts/dns/out/agent-access.zone` | Render output. Commit a golden copy under the test fixture, not this generated file, if the golden test compares bytes. |

### package.json

| Script | Command |
| --- | --- |
| `dns:render` | `tsx scripts/dns/render-zone.ts` |
| `dns:publish` | `tsx scripts/dns/publish-zone.ts` |
| `dns:verify` | `tsx scripts/dns/verify-zone.ts` |

### Environment

| Variable | Used by | Required |
| --- | --- | --- |
| `AGENT_HOST` | render, publish, verify | Yes. The registrable name under `_agents`, for example `example.com`. |
| `PUBLIC_ORIGIN` | render | Yes. HTTPS origin of the capability document and agent card, no trailing slash. |
| `DNS_PROVIDER` | publish | `cloudflare` when applying. Empty on dry-run. |
| `CLOUDFLARE_API_TOKEN` | publish `--apply` | Yes for Cloudflare. |
| `CLOUDFLARE_ZONE_ID` | publish `--apply` | Yes for Cloudflare. |

`render-zone.ts` reads `AGENT_HOST` and `PUBLIC_ORIGIN` from the environment and substitutes them into `agent-access.zone.json`. Missing either variable exits non-zero and writes nothing.

### Zone document

`agent-access.zone.json` lists records, not a provider payload:

- SVCB `_wisestack._mcp._agents` with `alpn=mcp`, `port=443`, `cap` = `${PUBLIC_ORIGIN}/.well-known/wisestack-capabilities.json`.
- SVCB `_wisestack._a2a._agents` with `alpn=a2a`, `port=443`, `cap` = `${PUBLIC_ORIGIN}/.well-known/agent-card.json`.
- TXT `_index._agents` with `v=aid1; agents=wisestack`.
- TXT `_ans.agent` with `v=ans1; version=v1.0.0; p=mcp,a2a; url=${PUBLIC_ORIGIN}/.well-known/agent-card.json`.

Render computes `cap-sha256` by fetching the capability document when `PUBLIC_ORIGIN` is reachable, or by hashing a local file passed as `--cap-file` for CI. CI uses `--cap-file` so render does not touch the network.

### Publish

Default is dry-run: print the Cloudflare API calls and exit 0 without sending them. `--apply` sends them only when `DNS_PROVIDER=cloudflare` and both Cloudflare variables are set. Any other provider name exits non-zero with the list of supported providers. There is no silent fallback.

### Verify

Resolve the four names. Check SVCB `alpn`, `port`, and `cap`. Fetch the capability document and compare its SHA-256 to `cap-sha256`. Exit non-zero on mismatch. This command is for an admin after publish. Tests use a fixture packet, not the public resolver.

---

## 8. Public documentation site

The marketing site already links to docs. [`src/pages/docs/index.astro`](../../src/pages/docs/index.astro) is three cards. [`src/pages/docs/api.astro`](../../src/pages/docs/api.astro) is four paragraphs and tells the reader to sign in for the real reference. There is no MCP page. Footer links are in [`src/marketing/components/Footer.astro`](../../src/marketing/components/Footer.astro).

Replace that with a public docs site on the marketing origin. No login. The pattern is the one Stripe, Twilio, and similar API products use: a docs home, task guides, then a reference with a persistent sidebar and a copy-paste example for every operation.

### Information architecture

| URL | Page |
| --- | --- |
| `/docs` | Docs home. Short intro, then cards into Quickstart, Authentication, MCP reference, and REST reference. The front door, not the whole doc set. |
| `/docs/quickstart` | Create a `wsk_` key, then one `find_cheap_models` call in MCP and the same call in curl. |
| `/docs/authentication` | Bearer key, one org per key, permissions, `enableApiAccess`, 401 and 403 bodies. |
| `/docs/errors` | Shared errors (`INSUFFICIENT_CREDITS`, validation, `FEATURE_DISABLED`) with a sample body. |
| `/docs/mcp` | Endpoint, stateless Streamable HTTP, Cursor and Claude client config, polling. |
| `/docs/mcp/[tool]` | One page per catalog tool. |
| `/docs/api` | REST reference home, grouped by Models, Model matcher, Evaluations, and Billing. Replaces the stub. |
| `/docs/api/[operation]` | One page per catalog operation. Same facts as the MCP page. |

Add a Docs item to [`src/marketing/components/Navbar.astro`](../../src/marketing/components/Navbar.astro). Add an MCP reference link in the footer next to API reference.

### Content

Guides are prose. Add an Astro content collection beside `blog` in [`src/content.config.ts`](../../src/content.config.ts), with markdown in `src/marketing/content/docs/`.

Reference pages are generated from the catalog with one dynamic route for MCP and one for REST. A new capability cannot ship on the server and stay off the site.

### Layout

`src/marketing/layouts/DocsLayout.astro` keeps the marketing header, footer, and dark mode.

- Left sidebar grouped into Guides, MCP, and REST. Current page highlighted. On small screens the sidebar is a disclosure at the top of the article.
- Article column with an "On this page" list of headings.
- Reference pages have a sticky example column. MCP pages show a `tools/call` body. REST pages show curl. A tab switches the sample. The sample can be copied.
- Previous and next links at the bottom of each page.
- A filter box on the sidebar matches titles on the page. Full-text search can wait.

Each reference page contains: one-paragraph summary, permission, inputs table, result fields (including the id to poll), error codes, and a complete example. The docs home and `/docs/api` link to those pages. A reader who opens `/docs/api` lands in the reference.

### Test gate

- Every catalog entry has a reachable `/docs/mcp/[tool]` page and a `/docs/api/[operation]` page.
- Guides render from the content collection.
- Signed-out check of `/docs`, `/docs/quickstart`, `/docs/authentication`, `/docs/mcp`, one tool page, `/docs/api`, and one operation page. The example is visible, sidebar links work, and the sentence about signing in for the real docs is gone.
- Docs home and one reference page at a narrow viewport. The sidebar still reaches every section.
- A unit test fails if a catalog entry has no permission, no example, or no REST path.

---

## 9. Out of scope

- A separate MCP repository, or an MCP server inside the Python Execution Plane.
- Platform-superadmin tools on the public endpoint.
- OAuth 2.1 dynamic client registration in v1. External services use `wsk_` keys. Protected-resource metadata can follow when interactive MCP clients need user login.
- Replacing the web app session API.
- ANS Gold, and TLSA, until the certificate and the Registration Authority are ready.
