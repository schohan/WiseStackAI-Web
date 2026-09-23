# Model Trials — implementation status

**Phase:** C (OpenRouter chat inference). Full PRD / UC-1.13 is Phase D.

## Supported

- One-shot `modelTrials` documents (create = run)
- Workspace Trials tab (after Evaluations), wizard, results, poll, cancel
- Feature gate `enableModelTrials` + `trial.read` / `trial.run`
- Credits: 1 per model, deduct on submit, refund on fail/cancel/orphan
- Mixed per-model OpenRouter errors: job `completed`, credits kept; all-fail refunds
- Winner → evaluation shortlist when a catalog `modelId` resolves; winner must have successful text
- Execution Plane: `POST /trials/run` (TS mock + Python), status, results, cancel, admin list
- Live chat when `FEATURE_OPENROUTER_TRIALS` + `OPENROUTER_API_KEY` and no `mock_scenario`
- Platform Ops **Trials** tab + overview counts + live EP jobs
- Live-run categories: chat-like (`text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`)

## Gaps

- TTS / image live run, LLM-as-judge, replace top 10 by hand
- Feature PRD UC-1.13 / UC-0.7 (Phase D)
