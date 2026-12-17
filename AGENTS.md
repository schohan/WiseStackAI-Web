## Workflow Orchestration

### 1. Plan Mode Default
- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)
- If something goes sideways, STOP and re-plan immediately - don't keep pushing
- Use plan mode for verification steps, not just building
- Write detailed specs upfront to reduce ambiguity

### 2. Subagent Strategy to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

### 3. Self-Improvement Loop
- After ANY correction from the user: update 'docs/plans/lessons.md' with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for relevant project

### 4. Verification Before Done
- Never mark a task complete without proving it works
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"
- Run tests, check logs, demonstrate correctness

### 5. Demand Elegance (Balanced)
- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes - don't over-engineer
- Challenge your own work before presenting it

### 6. Autonomous Bug Fixing
- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests -> then resolve them
- Zero context switching required from the user
- Go fix failing CI tests without being told how

## Task Management
1. **Plan First**: Write plan to 'docs/plans/todo.md' with checkable items
2. **Verify Plan**: Check in before starting implementation
3. **Track Progress**: Mark items complete as you go
4. **Explain Changes**: High-level summary at each step
5. **Document Results**: Add review to 'docs/plans/todo.md'
6. **Capture Lessons**: Update 'docs/plans/lessons.md' after corrections

## Runbooks
- `docs/runbooks/` is the one home for operations docs: superadmin tasks ("Run the platform": setting up, settings, tracing, logs, mock or live, backups) and one page per product workflow. Don't start a second operations folder; add a page here from `_template.md` (workflow) or `_task-template.md` (operator task).
- A change to a workflow's code path, data, settings or failure modes, or to an ops command a task uses, updates its runbook in the same commit.
- `src/test/docs/doc-paths.test.ts` fails if a living doc (anything in `docs/` outside `archive/` and `plans/`) cites a file that no longer exists.

## UI and styles
- Before building or changing any UI, read `src/styles/components.css`, `src/styles/theme.css`, `src/components/ui/` and the "CSS and Tailwind" section of `docs/00-llm-context/coding-standards.md`, and use what is there. Look at the comparison page (`src/components/quick-compare/Comparison*.svelte`), the visual reference, for how surfaces, tabs, toggles and switches should look.
- Do not hand-write a look that a shared class or `ui/` component already gives (cards, panels, badges, buttons, tabs, toggles, switches, notices, section labels, page titles). If something is missing, add one shared class or component, list it in the coding standards, then use it; never a page-local variant.
- Status colours are emerald (success), amber (warning), red (danger), sky (info). Every new style has a dark-mode value.
- Check the change at desktop and phone width and in dark mode, next to a page that already uses the same pieces.

## Core Principles
- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.