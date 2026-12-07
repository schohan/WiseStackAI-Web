# Quick Compare — implementation status

## Shipped

- Project **Shortlist** stage before **Benchmark** (gated), `/app/projects/:id/shortlist`
- One-shot `quickCompares` documents (create = run)
- Feature gate `enableQuickCompare` + `quickCompare.read` / `quickCompare.run`
- Wizard / results / poll UI
- Winner → benchmark shortlist
- Platform Ops Quick Compare tab
- Live chat when `FEATURE_OPENROUTER_QUICK_COMPARE` + `OPENROUTER_API_KEY` and no `mock_scenario`

## Gaps

- TTS/image live run
- PRD UC-1.13 / UC-0.7 (Phase D)
