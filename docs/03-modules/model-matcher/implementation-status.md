# Model Matcher — implementation status

## Shipped

- Workspace tab **Model Matcher** before **Evaluations** (gated)
- One-shot `modelMatchers` documents (create = run)
- Feature gate `enableModelMatcher` + `modelMatcher.read` / `modelMatcher.run`
- Wizard / results / poll UI
- Winner → evaluation shortlist
- Platform Ops Model Matcher tab
- Live chat when `FEATURE_OPENROUTER_MODEL_MATCHER` + `OPENROUTER_API_KEY` and no `mock_scenario`
- Legacy `/trials` app redirects and API aliases

## Gaps

- TTS/image live run
- PRD UC-1.13 / UC-0.7 (Phase D)
