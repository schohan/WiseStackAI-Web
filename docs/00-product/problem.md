# WiseStackAI — Problem and value

This is the one home for the problem statement. Other product docs link here instead of repeating it.

**One line:** Enterprise AI teams spend weeks choosing LLMs and often overpay, because they have no single place to compare, test and watch models for the use cases they ship. WiseStackAI lets a team start a project for a use case, compare models quickly, test them on its own golden data, record an approved model, and keep that choice under review.

---

## The market

- **Many models, many providers.** Each has different prices, context windows, quality and hosting options.
- **Constant change.** New models, price changes and deprecations arrive every week.
- **No single source of truth.** Facts are spread across provider docs, benchmark sites and team knowledge.

Switching LLM providers is cheaper than switching clouds: an app can move once a comparable model has been tested. Lock-in is low, so the cost of *not* re-checking is high.

---

## The enterprise problem

1. **Decision complexity.** Comparing many models on quality, cost, compliance and latency is slow. Teams spend days of research on each new AI use case.
2. **Re-benchmark burden.** Every new candidate means re-running tests on golden data. The "best" choice goes stale quickly.
3. **Compliance risk.** HIPAA, GDPR, SOC 2 and data residency rule out many options, and checking them by hand is error-prone.
4. **Cost leakage.** Teams pay for more capability than they need, or miss cheaper models that meet the same bar.
5. **Scattered decisions.** Choices live in spreadsheets, chat threads and meeting notes, with no audit trail and no way to revisit them when the market changes.

The result: teams either keep expensive, outdated choices to avoid re-testing, or run one-off benchmarks that go stale.

Who feels this, and how they use the product: [personas.md](personas.md).

---

## What WiseStackAI does

- **Projects.** One project per use case. A project holds its prompts, golden datasets, Quick Compares, benchmarks and decisions. Each Quick Compare and benchmark picks its own scenario (for example support chat, extraction or summarization); the project keeps one approved model per scenario.
- **Model registry.** A catalog of providers and models with prices, capabilities and benchmark scores, refreshed by scheduled registry refresh jobs.
- **Compare and Quick Compare.** Side-by-side catalog comparison, and a fast run of one prompt across several models to get a shortlist.
- **Golden datasets.** Upload labeled rows, copy a sample, or draft cases from documents or pasted text ([golden-synthesis.md](golden-synthesis.md)). Datasets are scanned for personal data.
- **Benchmarks and recommendations.** Run the shortlist on a golden dataset in the background, then get Performance, Budget and Balanced recommendations.
- **Decisions.** A recommended model is proposed, reviewed (with comments) and approved; approval sets the project's approved model for that scenario. Decisions can be exported as a brief.
- **Governance.** Model access lists limit which creators and hosts can be used; an append-only audit log can be searched and exported.
- **Cost.** Planning (projected cost from estimates or real usage, cheaper alternatives, guardrails) and spend views.
- **Drift watch.** Scheduled checks on approved models for price changes, deprecations and new matching models, and on a comparison's chosen model for changed answers. It ships behind a release flag that is off by default.

Feature detail lives in [`docs/features/`](../features/README.md) and the module docs under [`docs/03-modules/`](../03-modules/). What is built and what is not: [user-stories-by-module.md](user-stories-by-module.md).

---

## Value

| Value | What changes |
| --- | --- |
| Time to decision | A use case goes from first compare to approved model in one place, instead of weeks of research. |
| Cost | Budget recommendations and planning views show cheaper models that meet the bar. |
| Risk | Model access removes creators and hosts the organization doesn't allow before testing. |
| Continuity | Drift watch flags price changes and better new models for approved choices. |
| Auditability | Decisions, approvers, comments and changes are recorded and exportable. |

The quantified claims used in marketing (hours saved, percentage savings) are targets, not measured results.


## Misc Info from internet

Following is shared from OpenRouter, December 2026.

Share of guardrails by customer type.

Spend limit	Enforce ZDR	Content / PII filter	Model allow/block	Provider allow/block	Data region
Large orgs	49%	37%	24%	27%	25%	4.0%
Startups	46%	32%	25%	26%	27%	3.9%
Developers	45%	24%	29%	26%	20%	1.6%
Hobbyists	27%	19%	15%	19%	38%	0.7%
Source: OpenRouter · data through Nov 30