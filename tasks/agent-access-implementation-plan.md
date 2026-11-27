# External agent access — implementation plan

**Source spec:** [`docs/02-architecture/06-external-agent-access.md`](../docs/02-architecture/06-external-agent-access.md)

**Scope:** Control Plane in this repo (`wisestackai-web`). The Execution Plane is unchanged. Public docs ship on the marketing origin.

This is the execution plan. The architecture doc is the target. Each phase ends in a state that can be merged with its test gate green.

---

## 1. Goals

1. Let an external service, with an org API key, find cheap models, run a model matcher, run an evaluation, and read org billing.
2. Expose that surface as stateless MCP, and document the same operations as REST, from one catalog.
3. Publish discovery (agent card, capability document, DNS-AID records, ANS hint) without a second list of capabilities.
4. Replace the `/docs` and `/docs/api` stubs with a public docs site a client can use without signing in.

## 2. Constraints

- Tools call existing services in `apps/control-plane/src/lib/modules/`. They do not call the Execution Plane and they do not HTTP-loop into Astro routes.
- `apps/control-plane/src/lib/mcp/` and `apps/control-plane/src/lib/agent-access/` stay free of Astro types.
- Cookie-session behavior of `requirePermission` stays as it is. API-key callers take the extra checks in Phase 0.
- Platform-superadmin routes stay off the catalog.
- DNS publish defaults to dry-run. CI never calls a DNS provider.
- Reference pages are generated from the catalog. Guides are markdown in a content collection.

## 3. Phase roadmap

| Phase | Outcome |
| --- | --- |
| **0** | Machine auth: one org, permission intersection, `enableApiAccess`, audit |
| **1** | Capability catalog, with a test that every entry is complete |
| **2** | Docs shell, guides, header and footer links |
| **3** | MCP and REST reference pages generated from the catalog. `/docs/api` is that reference |
| **4** | MCP server at `/api/mcp`, tools registered from the catalog |
| **5** | Agent card, capability document, Link header |
| **6** | DNS scripts and a golden render test |
| **7** | A2A tasks for matcher and evaluation |
| **8** | ANS Bronze checklist for ops. No application code on the request path |

Critical path: 0 → 1 → 2 → 3 → 4 → 5 → 6. Phase 7 waits on 4. Phase 8 waits on a fixed public hostname and on 5.

---

## 4. Phase 0 — Machine auth

**Outcome:** A bearer `wsk_` key is bound to its org. A call is allowed only when the permission is on the key and still held by the creator's current org role. Orgs with `enableApiAccess: false` (the free plan in `DEFAULT_FEATURE_FLAGS`) are rejected. Cookie sessions are unchanged.

### Tasks

- [x] **0.1** Add `requireMachineAccess` in `apps/control-plane/src/lib/mcp/auth.ts` (or `apps/control-plane/src/lib/middleware/api-key-access.ts` if it must be shared without an MCP import). Input: the `ApiKeyAuthSession` from `isApiKeyAuth`, the target org id, and a permission. Checks: key status already enforced by `requireAuth`; `apiKey.organizationId` equals the target org; permission is in `apiKey.permissions`; creator still has that permission via the existing membership lookup; `enableApiAccess` is on for that org (`organization.schema.ts` flags).
- [x] **0.2** From `requirePermission`, when `isApiKeyAuth(session)` is true, call `requireMachineAccess` before returning the membership. When the session is a cookie session, skip it. Web UI routes keep working with cookies.
- [x] **0.3** Reject a client org id that does not match the key. MCP tools in Phase 4 do not accept an org id. REST routes keep `:orgId` in the path and fail with 403 when it disagrees with the key.
- [x] **0.4** Write an audit row on each allowed machine call with `createAuditEntry`. Include the key id. Do not include the raw bearer token.
- [x] **0.5** On key creation (`ApiKeyService.createApiKey`), reject permission strings the creator does not hold, and reject `scope: "system"` on the org route. This closes the escalation gap in `docs/03-modules/api-key/implementation-status.md`.

### Test gate

Vitest, with the existing in-memory Mongo setup:

- [x] Expired, revoked, and unknown keys return 401.
- [x] Key for org A used on org B returns 403.
- [x] Permission present on the role and missing on the key returns 403.
- [x] Permission present on the key and missing on the creator's role returns 403.
- [x] `enableApiAccess` off returns 403 with a stable code.
- [x] A cookie session with the same user still passes `requirePermission` without a key permission list.
- [x] An allowed call writes one audit row and the row does not contain `wsk_`.

---

## 5. Phase 1 — Capability catalog

**Outcome:** `apps/control-plane/src/lib/agent-access/catalog.ts` lists the fourteen operations in the architecture doc, section 5. Nothing serves them yet.

### Tasks

- [x] **1.1** Define the entry type: `id`, `summary`, `permission`, `completion` (`sync` or `poll`), `inputs[]` (name, type, required, description), `resultFields[]`, `errors[]`, `mcpTool`, `rest: { method, path }`, `example` (MCP `tools/call` arguments and a curl snippet).
- [x] **1.2** Add the fourteen entries. REST paths and service names match the architecture doc table. Inputs for `find_cheap_models` match `previewTopN` (`categoryId`, optional `providerSlugs`, optional `topN`). Inputs for `run_model_matcher` match `CreateModelMatcherInput`.
- [x] **1.3** Export helpers: `getCapability(id)`, `listCapabilities()`, `capabilitiesByGroup()` with groups Models, Model matcher, Evaluations, Billing.

### Test gate

- [x] Every entry has a non-empty permission, a non-empty example, a REST method, and a REST path.
- [x] MCP tool names are unique. REST method + path pairs are unique.
- [x] `run_model_matcher` and `run_evaluation` are `poll` completions and their result fields include the id the client polls.
- [x] The catalog does not contain an admin credit-grant or plan-change entry.

---

## 6. Phase 2 — Docs shell and guides

**Outcome:** `/docs` is a docs home. Quickstart, authentication, and errors are real articles. The marketing header has Docs. The footer still has API reference and gains MCP reference. Signed-out readers can open every guide.

### Tasks

- [x] **2.1** Add a `docs` content collection in `apps/control-plane/src/content.config.ts`, loader base `apps/control-plane/src/marketing/content/docs`, schema: `title`, `description`, `order`, `section` (`guides`), `draft`.
- [x] **2.2** Write `quickstart.md`, `authentication.md`, and `errors.md`. Quickstart shows key creation, then one `find_cheap_models` call as MCP JSON and as curl against `GET /api/orgs/:orgId/model-matcher/preview`. Authentication documents the Phase 0 rules. Errors include `INSUFFICIENT_CREDITS`, validation, and `FEATURE_DISABLED` with a JSON body.
- [x] **2.3** Add `apps/control-plane/src/marketing/layouts/DocsLayout.astro`. Marketing header, footer, and dark mode stay. Inside: left sidebar (Guides, and empty MCP and REST groups until Phase 3), "On this page" from headings, previous and next, sidebar filter that matches link text on the page. On a narrow viewport the sidebar is a disclosure above the article.
- [x] **2.4** Replace `apps/control-plane/src/pages/docs/index.astro` with the docs home: short intro and cards to Quickstart, Authentication, `/docs/mcp`, and `/docs/api`. Remove the three-card dead end that sends people to `/features` and `/pricing` as if those were the docs.
- [x] **2.5** Add routes `apps/control-plane/src/pages/docs/quickstart.astro`, `authentication.astro`, `errors.astro` that render the collection entries through `DocsLayout`. An MCP overview page at `/docs/mcp` can be a short guide in this phase (endpoint, stateless transport, Cursor and Claude config, polling). The per-tool pages arrive in Phase 3.
- [x] **2.6** Add `{ href: "/docs", label: "Docs" }` to `navLinks` in `apps/control-plane/src/marketing/components/Navbar.astro`. Add `{ href: "/docs/mcp", label: "MCP reference" }` beside API reference in `apps/control-plane/src/marketing/components/Footer.astro`.

### Test gate

- [x] Content collection loads the three guides and skips `draft: true`.
- [x] Signed-out browser check: `/docs`, `/docs/quickstart`, `/docs/authentication`, `/docs/errors`, `/docs/mcp`. Sidebar links work. The sentence "available inside the app once you're signed in" is gone from any docs page.
- [x] Narrow viewport: docs home and quickstart. The disclosure opens and lists the guides.

---

## 7. Phase 3 — Reference pages

**Outcome:** `/docs/api` is a REST reference grouped by catalog group, with one page per operation. `/docs/mcp/[tool]` is one page per tool. Both are generated from the catalog. Examples are on the page.

### Tasks

- [x] **3.1** Add `apps/control-plane/src/pages/docs/mcp/[tool].astro` and `apps/control-plane/src/pages/docs/api/[operation].astro`. Unknown ids return 404.
- [x] **3.2** Replace `apps/control-plane/src/pages/docs/api.astro` with the REST reference home: four groups, each linking to its operations. A reader who only opens `/docs/api` sees endpoints, not another overview with no paths.
- [x] **3.3** Reference page body, from the catalog entry: summary, permission, inputs table, result fields, errors, sticky example column. MCP page defaults to the `tools/call` sample. REST page defaults to curl. A tab switches. Copy control on the sample.
- [x] **3.4** Sidebar MCP and REST groups list every catalog entry. Previous and next walk the catalog order within the group, then the next group.
- [x] **3.5** Delete the stub copy in the old `api.astro` (models, evaluations, recommendations, and drift paragraphs that name no method or path). Recommendations and drift are not in this catalog. Do not document them on `/docs/api` until they are catalog entries.

### Test gate

- [x] A test renders, or requests, every catalog id under `/docs/mcp/[tool]` and `/docs/api/[operation]` and expects 200.
- [x] An unknown tool and an unknown operation return 404.
- [x] Signed-out browser check: `/docs/api`, one operation page, `/docs/mcp`, one tool page. The example is visible. Sidebar filter narrows the list. Narrow viewport still opens the full sidebar list.
- [x] Page source for an operation includes its REST path and its permission.

---

## 8. Phase 4 — MCP server

**Outcome:** `POST /api/mcp` speaks stateless Streamable HTTP. `tools/list` matches the catalog. `tools/call` runs the matching service for the key's org.

### Tasks

- [x] **4.1** Add `@modelcontextprotocol/sdk`. Build the server in `apps/control-plane/src/lib/mcp/server.ts` by iterating the catalog. Tool name, description, and input schema come from the entry.
- [x] **4.2** Implement handlers in `apps/control-plane/src/lib/mcp/tools/` as thin wrappers:
  - `find_cheap_models` → `ModelScoringService.previewTopN`
  - `compare_models` → `AnalysisService.compareModels`
  - `estimate_model_matcher` → `ModelMatcherService.estimateForCategory`
  - `run_model_matcher` → `ModelMatcherService.createAndRun` (return the document id and status; do not wait for the Execution Plane)
  - `get_model_matcher` → `ModelMatcherService.getModelMatcher`
  - `set_model_matcher_winner` → `ModelMatcherService.setWinner`
  - `estimate_evaluation` → `EvaluationService.getEstimatedCreditCost`
  - `create_evaluation` → `EvaluationService.createEvaluation`
  - `run_evaluation` → `EvaluationService.runEvaluation`
  - `get_evaluation` → `EvaluationService.getEvaluation`
  - `get_evaluation_results` → `EvaluationService.getResults`
  - `get_credits` → `BillingService.getBalance`
  - `get_billing_status` → `BillingService.getBillingStatus`
  - `open_billing_portal` → existing portal session helper used by `apps/control-plane/src/pages/api/orgs/[orgId]/billing/portal.ts`
- [x] **4.3** `apps/control-plane/src/pages/api/mcp.ts` uses the stateless Streamable HTTP transport. Auth is `requireAuth` plus `requireMachineAccess` for the tool's permission. Org id comes from the key.
- [x] **4.4** Map service errors to MCP tool errors with the existing codes: `INSUFFICIENT_CREDITS`, `FEATURE_DISABLED`, validation. Estimate tools stay read-only and do not enqueue work.
- [x] **4.5** Point the quickstart guide's MCP URL at `/api/mcp` on the public origin.

### Test gate

- [x] SDK client against the handler: `initialize`, then `tools/list` names equal the catalog's `mcpTool` set.
- [x] `tools/call` `get_credits` with a fixture key returns the billing balance for that org.
- [x] `run_model_matcher` and `run_evaluation` return an id while the mock Execution Plane is the backend. The test does not wait for a terminal status.
- [x] `INSUFFICIENT_CREDITS` from a run is a tool error with that code.
- [x] A key missing `modelMatcher.run` cannot call `run_model_matcher`.

---

## 9. Phase 5 — Discovery documents

**Outcome:** Public JSON for the agent card and the capability document. Both are derived from the catalog. The capability document hash is stable for DNS.

### Tasks

- [x] **5.1** `GET /.well-known/wisestack-capabilities.json` serializes the catalog (id, summary, permission, mcp tool, REST method and path, completion). No secrets.
- [x] **5.2** `GET /.well-known/agent-card.json` is an A2A v1.0 card. `supportedInterfaces` lists MCP Streamable HTTP at `/api/mcp`. Skills: `find-cheap-models`, `run-model-matcher`, `run-evaluation`, `billing`. Security requirement: HTTP bearer. `GET /.well-known/agent.json` returns the same document.
- [x] **5.3** Public-origin responses include `Link: </.well-known/agent-card.json>; rel="service-desc"; type="application/json"`.
- [x] **5.4** These routes do not require a key.

### Test gate

- [x] Card JSON validates against the fields the architecture doc requires (`supportedInterfaces`, skills, bearer security).
- [x] Capability document ids equal `listCapabilities()` ids.
- [x] SHA-256 of the capability response body is exposed to the DNS render script (Phase 6) as a function `hashCapabilityDocument()` with a unit test.

---

## 10. Phase 6 — DNS scripts

**Outcome:** `pnpm dns:render` writes a BIND snippet with no network. `pnpm dns:publish` prints Cloudflare changes and does not send them unless `--apply`. `pnpm dns:verify` is an admin command.

### Tasks

- [x] **6.1** `scripts/dns/agent-access.zone.json` with the four records in the architecture doc (MCP SVCB, A2A SVCB, `_index` TXT, `_ans` TXT). Host and origin are `${AGENT_HOST}` and `${PUBLIC_ORIGIN}` placeholders.
- [x] **6.2** `scripts/dns/render-zone.ts`. Requires `AGENT_HOST` and `PUBLIC_ORIGIN`. Writes `scripts/dns/out/agent-access.zone`. `--cap-file <path>` hashes that file into `cap-sha256` and does not fetch. Without `--cap-file`, fetch `${PUBLIC_ORIGIN}/.well-known/wisestack-capabilities.json`. Missing env exits non-zero and writes nothing.
- [x] **6.3** `scripts/dns/publish-zone.ts`. Default dry-run prints the Cloudflare upserts and exits 0. `--apply` requires `DNS_PROVIDER=cloudflare`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ZONE_ID`. Any other `DNS_PROVIDER` exits non-zero and names the supported provider.
- [x] **6.4** `scripts/dns/verify-zone.ts`. Resolve the four names, check `alpn`, `port`, and `cap`, fetch the capability document, compare SHA-256 to `cap-sha256`. Non-zero on mismatch.
- [x] **6.5** Add `dns:render`, `dns:publish`, and `dns:verify` to `package.json`.

### Test gate

- [x] Golden file: render with a fixed `AGENT_HOST`, `PUBLIC_ORIGIN`, and `--cap-file` matches `scripts/dns/fixtures/agent-access.zone`. No sockets opened (the test fails if render is invoked without `--cap-file` in CI).
- [x] Render without `AGENT_HOST` exits non-zero and does not create the output file.
- [x] Publish without `--apply` does not call `fetch`. A unit test can stub `fetch` and assert it was not called.
- [x] Verify against a fixture packet (recorded answers), not the public resolver. A wrong `cap-sha256` fails the fixture test.

---

## 11. Phase 7 — A2A tasks

**Outcome:** An authenticated A2A JSON-RPC endpoint runs matcher and evaluation as tasks. The agent card lists that interface.

### Tasks

- [x] **7.1** Endpoint for A2A `message/send` (and task get) under a path recorded on the card, for example `/api/a2a`. Auth is the same machine-auth helper.
- [x] **7.2** Skills `run-model-matcher` and `run-evaluation` create a task, call `createAndRun` or `runEvaluation`, and move `submitted` → `working` → `completed` or `failed` as the existing poll methods report status. `find-cheap-models` and `billing` may complete in the first response.
- [x] **7.3** Add the A2A interface to `supportedInterfaces` on the agent card. Update the A2A SVCB `cap` only if the card URL changes. It should stay `/.well-known/agent-card.json`.

### Test gate

- [x] A task created for `run-model-matcher` returns an id and reaches a terminal state against the mock Execution Plane.
- [x] A key without `evaluation.run` cannot start an evaluation task.
- [x] The card's interface list includes both MCP and A2A after this phase.

---

## 12. Phase 8 — ANS registration (ops)

**Outcome:** A checklist an admin can execute once the public hostname is fixed. No ANS client in the request path.

### Tasks

- [ ] **8.1** Confirm `AGENT_HOST` and `PUBLIC_ORIGIN` in the production environment match the hostname that will be registered.
- [ ] **8.2** Publish the zone with `pnpm dns:publish --apply` after a dry-run review. Run `pnpm dns:verify`.
- [ ] **8.3** Register `ans://v1.0.0.agent.<product-domain>` with an ANS Registration Authority at Bronze (ACME proof of control, public TLS cert, RA identity cert).
- [ ] **8.4** Confirm the `_ans` TXT record matches the rendered zone. Defer TLSA (Silver) and the transparency log (Gold) until the certificate and the RA are ready.

### Test gate

- [ ] Ops notes the RA, the ANSName, and the verify command output in the deployment record. There is no automated test against the public RA.

---

## 13. Browser verification for the docs site

Run this once Phase 3 is in, and again after Phase 4 if quickstart samples change. Signed out.

1. Open `/docs`. Cards go to quickstart, authentication, MCP, and REST.
2. Open `/docs/quickstart`. Both the MCP sample and the curl sample are visible.
3. Open `/docs/authentication`. The bearer format and the one-org rule are on the page.
4. Open `/docs/mcp` and one tool page. Sidebar highlights the tool. The example column has a `tools/call` body.
5. Open `/docs/api` and one operation page. The path and method are visible. The old "sign in" sentence is absent.
6. Repeat `/docs` and one reference page at a narrow width. The sidebar disclosure reaches Guides, MCP, and REST.

Desktop and one narrow width are enough. These pages are marketing content, not an authenticated app workflow.

---

## 14. Done when

- Phase 0 through Phase 6 test gates are green.
- A signed-out reader can follow `/docs` to a tool page and a REST operation page and copy an example.
- `tools/list` matches the catalog.
- `pnpm dns:render` matches the golden file with no network.
- The architecture doc status line is updated from "Design" to "Implemented" for the phases that have shipped. Phase 7 and Phase 8 can follow in a later merge.
