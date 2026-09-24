# Model Matcher Results: Compare & Rate UX

## Plan
- [x] Dual-pane fixed-height comparator (sync scroll, pickers, expand/focus)
- [x] Pairwise vote bar + optional stars; persist judgments (user + llm_judge)
- [x] Live leaderboard (Elo + W–L); Confirm winner → setWinner
- [x] Gallery mode with truncated cards → Open in Compare

## Review
- Schema: `judgments[]` on match docs; `POST .../judgments` API
- Ranking: `matcher-preference-ranking.ts` (Elo + champ-vs-unrated queue)
- UI: Compare (55vh panes, sticky vote bar) + Gallery + Leaderboard + Save winner
- Tests: ranking unit + flow `addJudgment` (18 passing)
