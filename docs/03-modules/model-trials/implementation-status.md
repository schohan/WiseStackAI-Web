# Model Trials — implementation status

**Phase:** B (mock inference jobs). OpenRouter live chat is Phase C. Full PRD / UC-1.13 is Phase D.

## Supported

- One-shot `modelTrials` documents (create = run)
- Workspace Trials tab (after Evaluations), wizard, results, poll, cancel
- Feature gate `enableModelTrials` + `trial.read` / `trial.run`
- Credits: 1 per model, deduct on submit, refund on fail/cancel/orphan
- Winner → evaluation shortlist when a catalog `modelId` resolves
- Mock Execution Plane: `POST /trials/run`, status, results, cancel, admin list
- Platform Ops **Trials** tab + overview counts + live EP jobs
- Live-run categories: chat-like (`text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`)

## Gaps

- OpenRouter / real inference (Phase C)
- TTS / image live run, LLM-as-judge, replace top 10 by hand
- Feature PRD UC-1.13 / UC-0.7 (Phase D)
