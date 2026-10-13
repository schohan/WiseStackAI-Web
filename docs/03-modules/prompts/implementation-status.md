# Prompts — implementation status

**Status:** Not started. Spec: [module-context.md](./module-context.md). Product story: UC-1.14.

## Shipped

Nothing. There is no `promptTemplates` collection, no `/prompts` workspace route, and no picker.

Nearby behavior that stays as-is until this module is built:

- Registry **Try this model** (`ModelQuickPrompt`) sends a one-off string to `quickPrompts`.
- Model Matcher stores the prompt string on the match. It does not reference a library.
- Model collections already use `private` | `team` | `org`. Prompt sharing should copy that select, not invent a fourth scope.

## Gaps

- Workspace column has Home, Model Matcher, Evaluations, Settings. Prompts is missing.
- No way to reuse text between Try this model and Model Matcher.
- No team or org sharing for prompt text.

## Not in this module

Quick prompt execution, match execution, credits, and evaluation datasets. Those modules only gain an optional `promptTemplateId` when a run started from a saved prompt.
