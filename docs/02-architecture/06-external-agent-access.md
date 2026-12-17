# External agent access

External services and agents call WiseStack with an org API key to rank cheap models, compare them, run Quick Compares and benchmarks, and read billing. MCP, A2A, REST and the public docs all read one capability catalog; none keeps its own list of operations.

Built: machine auth, the catalog, MCP, A2A tasks, discovery documents, public docs and the DNS scripts. Not yet done: publishing DNS records against a real provider and ANS registration (the [ops checklist](#8-ans-registration-checklist) below).

Related: [containers](02-containers.md), [job lifecycle](05-eval-pipeline.md), [API key module](../03-modules/api-key.md).

## 1. Surface

```mermaid
flowchart LR
  client[External agent or service]
  dns[DNS-AID SVCB]
  card[A2A Agent Card]
  mcp["MCP /api/mcp"]
  a2a["A2A /api/a2a"]
  rest[Org REST routes]
  catalog[Capability catalog]
  svc[Services]
  queue[Job queue and workers]

  client --> dns --> card
  client --> mcp --> catalog
  client --> a2a --> catalog
  client --> rest
  card --> catalog
  catalog --> svc
  rest --> svc
  svc --> queue
```

- **MCP** calls one tool per request.
- **A2A** wraps the same tools as tasks, for agents that delegate long-running work.
- **REST** is the same operation on the existing org routes.
- **DNS-AID** lets a client find the endpoints in DNS; **ANS** lets it trust that the domain owns the agent.

Long-running work (Quick Compare, benchmarks) goes through the normal services into the job queue. API keys never reach a job.

Superadmin actions (`pages/api/admin/`) are not in the catalog, the agent card or the public docs. There is no invoice list; `open_billing_portal` returns a Stripe Customer Portal URL.

## 2. Where the code lives

| Path | Role |
| --- | --- |
| `lib/agent-access/catalog.ts` | The capability list: id, summary, permission, inputs, results, errors, MCP tool name, REST method and path. `src/test/agent-access/catalog.test.ts` checks every entry has a permission, an example and a REST path. |
| `lib/agent-access/capability-document.ts` | The agent card and the capability document; the `Link` header added in `middleware.ts` |
| `lib/mcp/server.ts` | Registers one MCP tool per catalog entry (stateless Streamable HTTP, `@modelcontextprotocol/sdk`) and checks each call |
| `lib/mcp/execute-tool.ts` | Runs a tool by calling the service (`ModelScoringService`, `AnalysisService`, `QuickCompareService`, `BenchmarkService`, `BillingService`, `CreditSpendService`, Stripe portal) |
| `pages/api/mcp.ts` | MCP endpoint (POST, plus GET and DELETE as the spec requires) |
| `lib/a2a/tasks.ts`, `pages/api/a2a.ts` | A2A JSON-RPC endpoint; tasks stored in `a2aTasks` |
| `pages/.well-known/` | `agent-card.json`, `agent.json` (alias), `wisestack-capabilities.json` |
| `pages/docs/`, `marketing/layouts/DocsLayout.astro` | Public docs: quickstart, authentication, errors, REST and MCP reference rendered from the catalog |
| `scripts/dns/` | Zone render, publish and verify |

Tools never loop back over HTTP to Astro routes and never queue jobs themselves; the services do that. `lib/mcp/` and `lib/agent-access/` stay free of Astro types.

## 3. Authentication

Machine clients send `Authorization: Bearer wsk_<32 hex>`. Keys are created with `POST /api/orgs/:orgId/api-keys` (`apikey.create`) and stored as a SHA-256 hash (`lib/modules/api-key/api-key.schema.ts`).

For every call made with a key:

1. `requireAuth` (`lib/middleware/auth.ts`) accepts an active, unexpired key; a suspended org's key is refused. It counts the request against the org's `apiRateLimitPerMinute` (all its keys together) and answers `429 RATE_LIMITED` over it; see [API keys and the API rate limit](../runbooks/20-api-keys-and-rate-limit.md).
2. `assertApiKeyGrant` (`lib/middleware/api-key-access.ts`) checks that the key's org is the org in the URL (`ORG_MISMATCH`), that `enableApiAccess` is on for that org as the system-config module resolves it (`API_ACCESS_DISABLED`), and that the key itself carries the permission (`KEY_PERMISSION_DENIED`).
3. `requirePermission` (`lib/middleware/rbac.ts`) also checks the key creator's current role, so a key cannot do more than its creator.
4. The call writes an `apikey.use` audit row with the key id and permission. The secret is never logged.

MCP and A2A take no org id: the key's org is used. They call `requireMachineAccess`, which runs steps 2–4. Cookie sessions skip steps 2 and 4.

`enableApiAccess` is on for every plan.

## 4. Capability catalog

The org id in REST paths must be the key's org.

| MCP tool | REST | Permission | Completion |
| --- | --- | --- | --- |
| `find_cheap_models` | `GET /api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` | sync |
| `compare_models` | `POST /api/orgs/:orgId/analysis/compare` | `model.browse` | sync |
| `estimate_quick_compare` | `GET /api/orgs/:orgId/quick-compare/estimate` | `quickCompare.read` | sync |
| `run_quick_compare` | `POST /api/orgs/:orgId/quick-compare` | `quickCompare.run` | returns a match id (202) |
| `get_quick_compare` | `GET /api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.read` | poll |
| `set_quick_compare_winner` | `POST /api/orgs/:orgId/quick-compare/:matchId/winner` | `quickCompare.run` | sync |
| `estimate_benchmark` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId/estimate` | `benchmark.read` | sync |
| `create_benchmark` | `POST /api/orgs/:orgId/benchmarks` | `benchmark.run` | sync (201) |
| `run_benchmark` | `POST /api/orgs/:orgId/benchmarks/:benchmarkId/run` | `benchmark.run` | returns a run id (202) |
| `get_benchmark` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId` | `benchmark.read` | poll |
| `get_benchmark_results` | `GET /api/orgs/:orgId/benchmarks/:benchmarkId/results` | `benchmark.read` | sync |
| `get_credits` | `GET /api/orgs/:orgId/billing/credits` | `billing.view` | sync |
| `get_credit_spend` | `GET /api/orgs/:orgId/spend` | `billing.view` | sync |
| `get_billing_status` | `GET /api/orgs/:orgId/billing` | `billing.view` | sync |
| `open_billing_portal` | `POST /api/orgs/:orgId/billing/portal` | `billing.manage` | sync |

- `find_cheap_models` takes `categoryId`, optional `providerSlugs` and `topN`, and returns rank, score and cost. Pass the chosen `inferenceIds` to `run_quick_compare`.
- `run_quick_compare` takes `projectId`, `categoryId`, `prompt`, and optional `context`, `providerSlugs`, `topN`, `inferenceIds`, `teamId`. It passes no scenario, so the match is General. Poll until `completed`, `failed` or `cancelled`.
- `run_benchmark` spends credits. Not enough credits is `INSUFFICIENT_CREDITS` (402 on REST). Use the estimate tools first.

## 5. Discovery and protocols

Public, no key:

| URL | Body |
| --- | --- |
| `/.well-known/agent-card.json` | A2A Agent Card; `supportedInterfaces` lists MCP (`/api/mcp`) and A2A (`/api/a2a`), security is HTTP bearer |
| `/.well-known/agent.json` | Same card, for older clients |
| `/.well-known/wisestack-capabilities.json` | The catalog. DNS-AID `cap` points here |

Responses carry `Link: </.well-known/agent-card.json>; rel="service-desc"; type="application/json"`.

**MCP:** `POST /api/mcp`, stateless, one JSON-RPC call per request. Run tools return an id; get tools poll. No request stays open for a run.

**A2A:** `POST /api/a2a`, JSON-RPC, same bearer key.

- `message/send` with `message.metadata.skill` (`find-cheap-models`, `run-quick-compare`, `run-benchmark`, `billing`) and `message.metadata.input`. Cheap-models and billing tasks finish at once (`completed` or `failed`). Quick Compare and benchmark tasks start `working`.
- `tasks/get` with `params.id` polls the task, which reads the underlying match or benchmark and moves to `completed` or `failed`.

**DNS-AID** (SVCB and TXT, RFC 9460):

```text
_wisestack._mcp._agents.example.com.  IN SVCB 1 . alpn="mcp" port="443"
    cap="https://app.example.com/.well-known/wisestack-capabilities.json"
_wisestack._a2a._agents.example.com.  IN SVCB 1 . alpn="a2a" port="443"
    cap="https://app.example.com/.well-known/agent-card.json"
_index._agents.example.com.           IN TXT  "v=aid1; agents=wisestack"
_ans.agent.example.com.               IN TXT  "v=ans1; version=v1.0.0; p=mcp,a2a; url=https://app.example.com/.well-known/agent-card.json"
```

`cap-sha256` on each SVCB record is the SHA-256 of the capability document. DNSSEC signs the zone. No TLSA record yet.

**ANS** (draft-narajala-courtney-ansv2) ties the agent's identity to a domain verified with ACME by a Registration Authority. ANSName: `ans://v1.0.0.agent.<product-domain>`. Bronze only for now; Silver (TLSA) and Gold (transparency log) wait for a stable certificate and RA support. No ANS client runs on the request path.

## 6. DNS scripts

The scripts in `scripts/dns/` are the only supported way to change these records. They run with `tsx`.

| Script | Does |
| --- | --- |
| `pnpm dns:render` (`scripts/dns/render-zone.ts`) | Fills `scripts/dns/agent-access.zone.json` with `AGENT_HOST` and `PUBLIC_ORIGIN`, prints a BIND snippet and writes it to `out/agent-access.zone` in that folder. Hashes the capability document from `PUBLIC_ORIGIN`, or from `--cap-file` in CI. No other network use. |
| `pnpm dns:publish` (`scripts/dns/publish-zone.ts`) | Dry run: prints the Cloudflare API calls. `--apply` sends them when `DNS_PROVIDER=cloudflare`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are set. Any other provider exits non-zero. |
| `pnpm dns:verify` (`scripts/dns/verify-zone.ts`) | Live lookup of the four names; checks `alpn`, `port`, `cap` and `cap-sha256`. Exits non-zero on mismatch. For admins after publishing, not CI. |

`AGENT_HOST` is the name under `_agents` (for example `example.com`); `PUBLIC_ORIGIN` is the HTTPS origin of the card and capability document, without a trailing slash. Render exits non-zero and writes nothing if either is missing. Test fixtures are in `scripts/dns/fixtures/`.

## 7. Not built

- OAuth 2.1 dynamic client registration for interactive MCP clients (keys only).
- A versioned `/api/v1/...` alias (it would be an extra path on each catalog entry).
- A `list_invoices` capability.
- Superadmin tools on the public endpoint, and a separate MCP service.

## 8. ANS registration checklist

Ops runs this once the public hostname is fixed.

1. Confirm `AGENT_HOST` and `PUBLIC_ORIGIN` in production match the hostname being registered.
2. Review `pnpm dns:publish`, then run `pnpm dns:publish --apply` with the Cloudflare settings above.
3. Run `pnpm dns:verify` and keep its output in the deployment record.
4. Register `ans://v1.0.0.agent.<product-domain>` with an ANS Registration Authority at Bronze (ACME proof of control, public TLS certificate, RA identity certificate). Record the RA and the ANSName.
5. Confirm the `_ans` TXT record matches the rendered `out/agent-access.zone`.
