# External agent access

**Status:** Implemented for phases 0–7 (machine auth, catalog, public docs, MCP, discovery documents, DNS scripts, A2A tasks). Phase 8 is the ops checklist and has not been run against a DNS provider or an ANS Registration Authority. Build sequence: [`docs/plans/agent-access-implementation-plan.md`](../plans/agent-access-implementation-plan.md). ANS checklist: [`ans-registration-checklist.md`](ans-registration-checklist.md).

This document is for three readers. Product managers can stop after the scope and the public docs map. Developers own the Control Plane module, the catalog, and auth. System admins own DNS, ANS registration, and the scripts in section 7.

| Reader | Read |
| --- | --- |
| Product | [Scope](#2-product-scope), [Catalog](#5-capability-catalog), [Public docs](#8-public-documentation-site) |
| Developer | [Code home](#3-where-the-code-lives), [Auth](#4-authentication), [Catalog](#5-capability-catalog), [Protocols](#6-how-agents-find-and-call-wisestack) |
| System admin | [Protocols](#6-how-agents-find-and-call-wisestack), [DNS scripts](#7-dns-scripts) |

Related: [02-containers.md](./02-containers.md), [05-eval-pipeline.md](./05-eval-pipeline.md), [api-key implementation status](../03-modules/api-key/implementation-status.md).

---

## 1. What this exposes

External services call WiseStack to find cheaper models, run a Quick Compare, run a benchmark, and read org billing. The callable surface is one capability catalog. MCP, the public docs, and REST all read that catalog. They do not each keep a private list of operations.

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
  queue[Job queue and workers]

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
  svc --> queue
```

- **MCP** is how a client calls a tool.
- **REST** is the same operation over HTTP, on the org routes that already exist.
- **A2A** is how another agent delegates a long-running matcher or benchmark as a task.
- **DNS-AID** is how a client finds the endpoint in DNS.
- **ANS** is how a client trusts that the domain owns that agent.

Long-running work (Quick Compare, benchmarks) goes through the services into the job queue, like any other request; agent API keys never reach a job. See [05-eval-pipeline.md](./05-eval-pipeline.md).

---

## 2. Product scope

| Capability | What the client can do | Billing |
| --- | --- | --- |
| Cheap models | Rank models in a scoring category by the existing score, with optional provider and top-N filters | Read |
| Compare | Side-by-side cost, latency, and compliance for selected models | Read |
| Quick Compare | Estimate, start, poll, and record a winner for a prompt bake-off | Estimate, then spend on run |
| Benchmark | Estimate, create, start, poll, and read results | Estimate, then spend on run |
| Org billing | Credit balance, plan and limits, Stripe Customer Portal for invoices | Read, or manage for the portal |

Invoices are the Stripe Customer Portal (`POST /api/orgs/:orgId/billing/portal`). There is no invoice-list route. A `list_invoices` capability waits until `BillingService` can read Stripe invoices. The portal tool returns a URL. It does not scrape the portal.

Platform-superadmin actions (add credits to another org, change another org's plan) stay on `/api/admin/*`. They are not in the catalog, the agent card, or the public docs.

`enableApiAccess` is off on the free plan and on for starter, growth, business, and enterprise (`DEFAULT_FEATURE_FLAGS` in [`organization.schema.ts`](../../apps/control-plane/src/lib/modules/organization/organization.schema.ts)). A key for an org with the flag off is rejected.

---

## 3. Where the code lives

The server lives in this repo, the Control Plane. It is a module inside the existing Astro process, calling domain services in-process.

| Path | Role |
| --- | --- |
| `apps/control-plane/src/lib/agent-access/catalog.ts` | The capability list. MCP registration, public reference pages, the agent card, and the DNS capability document all import it. |
| `apps/control-plane/src/lib/mcp/server.ts` | Registers one MCP tool per catalog entry. |
| `apps/control-plane/src/lib/mcp/auth.ts` | Turns `Authorization: Bearer wsk_...` into a single-org actor. |
| `apps/control-plane/src/lib/mcp/tools/` | Thin wrappers. Each tool calls an existing service. |
| `apps/control-plane/src/pages/api/mcp.ts` | Stateless Streamable HTTP entry. |
| `apps/control-plane/src/marketing/layouts/DocsLayout.astro` | Public docs shell. |
| `apps/control-plane/src/marketing/content/docs/` | Guide markdown. |
| `scripts/dns/` | Zone render, publish, and verify. |

Services the tools call, and must not reimplement:

| Tool group | Service |
| --- | --- |
| Cheap models | `ModelScoringService.previewTopN` in `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.service.ts` |
| Compare | `AnalysisService.compareModels` |
| Quick Compare | `QuickCompareService` in `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts` |
| Benchmark | `BenchmarkService` in `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts` |
| Billing | `BillingService` in `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.service.ts` |

Tools do not HTTP-loop back into Astro routes, and they do not queue jobs themselves. Quick Compare and benchmark services already do that.

Transport is `@modelcontextprotocol/sdk` in **stateless** Streamable HTTP mode. Each POST is one JSON-RPC call. `run_quick_compare` and `run_benchmark` return an id. `get_quick_compare` and `get_benchmark` poll. The MCP request does not stay open for the run.

Keep `apps/control-plane/src/lib/mcp/` and `apps/control-plane/src/lib/agent-access/` free of Astro types so a later `scripts/mcp-server.ts` process can import them. v1 ships in the Astro process, beside the API layer in [02-containers.md](./02-containers.md).

---

## 4. Authentication

Machine clients send `Authorization: Bearer wsk_<32 hex chars>`. Keys are created with `POST /api/orgs/:orgId/api-keys` and stored as a SHA-256 hash. See [`api-key.schema.ts`](../../apps/control-plane/src/lib/modules/api-key/api-key.schema.ts).

Today `requireAuth` in [`apps/control-plane/src/lib/middleware/auth.ts`](../../apps/control-plane/src/lib/middleware/auth.ts) accepts the bearer key, then `requirePermission` in [`apps/control-plane/src/lib/middleware/rbac.ts`](../../apps/control-plane/src/lib/middleware/rbac.ts) checks the **key creator's role**. It does not check `apiKey.permissions`, and it does not require `apiKey.organizationId` to match the org in the URL. That gap is recorded in [api-key implementation status](../03-modules/api-key/implementation-status.md). The public surface cannot ship on it.

Machine auth, used by MCP and by org routes when the caller is an API key:

1. The key is active and unexpired.
2. `enableApiAccess` is on for the key's org.
3. The call is bound to `apiKey.organizationId`. A client-supplied org id that differs is rejected. MCP tools do not take an org id at all.
4. The permission is present on **both** `apiKey.permissions` and the creator's current org role. A key cannot escalate past its creator.
5. Each call writes an audit row (`createAuditEntry`) with the key id. The raw secret is never logged.

Cookie sessions for the web app keep the current `requirePermission` behavior. When `isApiKeyAuth(session)` is true, the extra checks above apply. When it is false, they do not.

---

## 5. Capability catalog

`apps/control-plane/src/lib/agent-access/catalog.ts` is the source of truth. Each entry has: `id`, summary, permission, `sync` or `poll`, inputs, result fields, errors, MCP tool name, REST method, and REST path. A unit test fails when an entry has no permission, no example, or no REST path.

The org id in REST paths is the key's organization. Callers send `Authorization: Bearer wsk_...`.

| Id | MCP tool | REST | Permission | Service | Completion |
| --- | --- | --- | --- | --- | --- |
| `find-cheap-models` | `find_cheap_models` | `GET /api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` | `ModelScoringService.previewTopN` | sync |
| `compare-models` | `compare_models` | `POST /api/orgs/:orgId/analysis/compare` | `model.browse` | `AnalysisService.compareModels` | sync |
| `estimate-quick-compare` | `estimate_quick_compare` | `GET /api/orgs/:orgId/quick-compare/estimate` | `quickCompare.read` | `QuickCompareService.estimateForCategory` | sync |
| `run-quick-compare` | `run_quick_compare` | `POST /api/orgs/:orgId/quick-compare` | `quickCompare.run` | `QuickCompareService.createAndRun` | returns match id (HTTP 202) |
| `get-quick-compare` | `get_quick_compare` | `GET /api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.read` | `QuickCompareService.getQuickCompare` | poll |
| `set-quick-compare-winner` | `set_quick_compare_winner` | `POST /api/orgs/:orgId/quick-compare/:matchId/winner` | `quickCompare.run` | `QuickCompareService.setWinner` | sync |
| `estimate-benchmark` | `estimate_benchmark` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId/estimate` | `benchmark.read` | `BenchmarkService.getEstimatedCreditCost` | sync |
| `create-benchmark` | `create_benchmark` | `POST /api/orgs/:orgId/benchmarks` | `benchmark.run` | `BenchmarkService.createBenchmark` | sync (HTTP 201) |
| `run-benchmark` | `run_benchmark` | `POST /api/orgs/:orgId/benchmarks/:benchmarkId/run` | `benchmark.run` | `BenchmarkService.runBenchmark` | returns run id (HTTP 202) |
| `get-benchmark` | `get_benchmark` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId` | `benchmark.read` | `BenchmarkService.getBenchmark` | poll |
| `get-benchmark-results` | `get_benchmark_results` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId/results` | `benchmark.read` | `BenchmarkService.getResults` | sync |
| `get-credits` | `get_credits` | `GET /api/orgs/:orgId/billing/credits` | `billing.view` | `BillingService.getBalance` | sync |
| `get-credit-spend` | `get_credit_spend` | `GET /api/orgs/:orgId/spend` | `billing.view` | `CreditSpendService.summarize` | sync |
| `get-billing-status` | `get_billing_status` | `GET /api/orgs/:orgId/billing` | `billing.view` | `BillingService.getBillingStatus` | sync |
| `open-billing-portal` | `open_billing_portal` | `POST /api/orgs/:orgId/billing/portal` | `billing.manage` | Stripe portal session | sync |

`find_cheap_models` inputs match `previewTopN`: `categoryId` (required), optional `providerSlugs`, optional `topN`. The response includes rank, score, and cost. The caller can stop there or pass `inferenceIds` into `run_quick_compare`.

`run_quick_compare` inputs are a subset of `CreateQuickCompareInput`: `projectId`, `categoryId`, `prompt` (required), optional `context`, `providerSlugs`, `topN`, `inferenceIds`, `teamId`. The tool does not pass `scenarioId`, so agent-started matches are General. Poll until status is `completed`, `failed`, or `cancelled`.

`create_benchmark` requires `name`, and unless `draft` is true, a dataset, version, and `modelIds`. `run_benchmark` spends credits. Insufficient credits are a tool error with code `INSUFFICIENT_CREDITS` (HTTP 402 on REST). Estimate tools are how a caller checks first.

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

The card is public metadata. The JSON-RPC endpoint requires the same bearer key. Skills match catalog groups: `find-cheap-models`, `run-quick-compare`, `run-benchmark`, `billing`.

Quick Compare and benchmark map to A2A tasks (`submitted`, `working`, `completed` or `failed`) because those runs already return 202. The task handler calls the same services as the MCP tools. Ship the card with discovery. Add the task endpoint after MCP tools are proven, then add that interface to `supportedInterfaces`.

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

Public guides live under [apps/control-plane/src/pages/docs](../../apps/control-plane/src/pages/docs/). The site serves a quickstart, authentication and error guides, and [REST](../../apps/control-plane/src/pages/docs/api/index.astro) and [MCP](../../apps/control-plane/src/pages/docs/mcp/index.astro) reference indexes. Dynamic routes under each index render the operation or tool reference.

---

## 9. Out of scope

- A separate MCP repository or MCP service.
- Platform-superadmin tools on the public endpoint.
- OAuth 2.1 dynamic client registration in v1. External services use `wsk_` keys. Protected-resource metadata can follow when interactive MCP clients need user login.
- Replacing the web app session API.
- ANS Gold, and TLSA, until the certificate and the Registration Authority are ready.
