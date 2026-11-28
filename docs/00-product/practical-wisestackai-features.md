# Making WiseStackAI more practical for enterprise teams

## What's already strong

The core loop is well designed: **scenario workspace → shortlist → golden dataset (including synthesis) → evaluation → three-tier recommendation → promoted choice → drift watch.** Three things set it apart:
- The workspace is a durable record of why a model was chosen.
- Golden synthesis lowers the cost of getting evaluation data.
- Model Matcher gives a fast first answer before a full evaluation.

## Gaps that block enterprise adoption

Most of what enterprises need to say "yes" is still **Planned or Partial**:
- **No approval step.** Engineering Leaders are meant to approve recommendations, but nothing models proposed vs. approved decisions.
- **Governance and reporting are missing:** compliance policies, reports/exports, org-scoped audit list/export, notifications and webhooks.
- **Invite emails are only partly wired**, which hurts onboarding.
- **Drift is only partly built.** Without it, "keep choices current" is only a promise.
- **Live testing runs only through OpenRouter.** Enterprises often use Azure OpenAI, Bedrock, Vertex or negotiated contracts, so results and cost projections won't match what they actually pay.
- **Navigation is fragmented.** Compare, Matcher, Collections, Prompts, Datasets and Evaluations are all separate places, and a first-time user won't know the next step.

## Workflows that deliver clear value

**1. New use case to approved model in days (the flagship workflow)**
1. Create a workspace from a scenario template.
2. Run Model Matcher on a real prompt to get a top-N shortlist quickly.
3. Generate a golden dataset from the team's own documents (synthesis) and review it.
4. Run an evaluation on the shortlist.
5. Review the Performance / Budget / Balanced recommendation.
6. Submit it for approval, then promote it and turn on drift watch.

*Needs:* a visible next-step checklist driven by the existing progress stages, and a "proposed → approved" decision status.

**2. Governed model approval**
Platform Lead sets compliance policies (HIPAA, GDPR, residency). The catalog is filtered automatically, workspaces only see allowed models, and an exception request goes to an approver. Every decision is exportable for auditors.
*Needs:* the Compliance module, an org audit export, and a one-click decision brief (PDF).

**3. New-model and regression response**
A new model is released, pricing changes or quality drifts. The system alerts the owner in Slack or Teams, automatically re-runs the stored golden dataset against the current production model and the new candidate, and sends a delta report. The owner then chooses Switch, Keep or Snooze, and the choice is logged.
*Needs:* the drift scanner, notifications, and scheduled re-evaluation.

**4. Cost optimization review (FinOps)**
Finance or a Platform Lead picks the workspaces with the highest spend. For each, the system runs the current production model against cheaper candidates on the same goldens, then shows projected savings next to the quality delta. The Budget tier becomes a savings proposal that the workspace owner approves.
*Needs:* TCO inputs (volume, token mix), and customer-supplied pricing for private contracts.

**5. Prompt and model change gate (CI)**
When a prompt or model config changes, a pipeline calls the API to run the evaluation. The build passes or fails against thresholds set in the workspace, and the result links back to the decision record.
*Needs:* API keys with evaluation scope, a webhook or callback, and pass/fail thresholds. The prompt library and datasets already provide the ingredients.

**6. Executive portfolio view**
A single dashboard lists every production model choice with its owner, last-evaluated date, drift status, monthly cost and approval state, so leaders can see what is stale or overpriced.
*Needs:* roll-ups over `validatedSelection`, driftWatch and billing data that already exist.

## Features that make these workflows work

- **Bring-your-own provider keys or endpoints** (Azure, Bedrock, Vertex, private deployments) in the Execution Plane, scoped per org. This is probably the highest-impact addition for real-world fit.
- **Workspace templates** by department (support, claims, contract review) that bundle a scenario, starter prompts, dataset schema and thresholds.
- **Dataset trust controls:** PII scan or redaction before synthesis, retention settings, and a quality score for goldens, such as duplicates and label confidence. Sensitive data is the main objection from security teams.
- **Review and comments** on recommendations, so approvers can respond without leaving the product.
- **Evaluation budget guardrails:** credit estimates before a run and per-team caps, as Model Matcher already does for credits.
- **A "what next" panel** on the workspace overview that uses the progress stages (Discovering → Saved → Monitoring) to offer one clear action.
- **SSO/SAML and custom roles** are Tier 3 in the docs, but many enterprise buyers will ask for them in procurement even for a pilot.

## Suggested priority

| When | Focus |
| --- | --- |
| **Now (unblocks pilots)** | Invite email, approval status on decisions, decision-brief export, org audit export, next-step checklist, PII controls on datasets |
| **Next (proves ongoing value)** | Drift scanner with Slack/Teams alerts, scheduled re-evaluation, bring-your-own provider, workspace templates |
| **Later (expands buyers)** | Compliance policies, TCO and FinOps dashboards, CI gate via API, portfolio dashboard, SSO and custom roles |

If you want to focus on one thing first, I'd pick **Workflow 3 (drift and re-evaluation)** together with **bring-your-own provider**. They turn WiseStackAI from a one-time selection tool into something teams keep open after the decision, which is what supports renewals.
