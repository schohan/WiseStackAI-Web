# UI Module: evaluations/trace

## Responsibility

Render evaluation **execution traces** for the user — the live and post-hoc view of every tool call, tool result, agent message, and error produced during an agent run. Includes the diff viewer that compares expected vs actual traces.

This is the primary trust-building UI surface called out in `docs/03-modules/evaluation/ui-flow-for-evaluation.md` §6.3 ("Error Breakdown Panel — CRITICAL TRUST LAYER") and §6.4 ("Drill-Down: Record Level View").

## Position in the architecture

```
                          (live)
RealtimeEventBus (SSE) ────────────────► TraceViewer.svelte ──► TraceTimeline ──► TraceStep
                                              │
                          (post-hoc)          │ refetch on `result` envelope
GET /api/orgs/:orgId/evaluations/             │
:evaluationId/trace?...           ◄───────────┘
                                              │
                                              ▼
                                          DiffViewer.svelte (when expected trace present)
```

## Dependencies

| Dependency | Use |
|------------|-----|
| `apps/control-plane/src/lib/modules/realtime/client-helpers.ts` | `subscribeToRunStream` for live events |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | TS types: `TraceEvent`, `ToolCallPayload`, `ToolResultPayload` |
| `apps/control-plane/src/components/ui/` | Shared primitives: `Modal`, `Tabs`, `Badge`, `Button`, `Card` |
| Tailwind v4 + theme tokens | Styling |
| `svelte` 5 (runes only) | Component runtime |

## Consumers

- `apps/control-plane/src/lib/features/evaluations/ui/EvaluationResultsDashboard.svelte` — embeds `TraceViewer` in a "Trace" tab.
- `apps/control-plane/src/lib/features/evaluations/ui/EvaluationWizard.svelte` Step 5 (Execution) — embeds `TraceTimeline` for the live execution view.
- `apps/control-plane/src/pages/app/evaluations/[evaluationId].astro` — Astro page that renders `EvaluationResultsDashboard` with `client:load`.

## File Layout

```
apps/control-plane/src/lib/features/evaluations/ui/trace/
├── design.md                  # this file
├── TraceViewer.svelte         # top-level container; owns data fetching + subscriptions
├── TraceTimeline.svelte       # vertical timeline of TraceStep items
├── TraceStep.svelte           # one step (tool_call → tool_result pair, agent_message, error)
├── ToolCallCard.svelte        # renders tool name + args; copyable JSON
├── ToolResultCard.svelte      # renders result + duration + success badge
├── AgentMessageCard.svelte    # renders agent text turns
├── ErrorCard.svelte           # renders error events with stack trace
├── DiffViewer.svelte          # expected vs actual; missing/extra/argument/order classification
├── TraceFilters.svelte        # filter chips: by event_type, by tool_name, by status
├── trace-utils.ts             # pure helpers: pairCallsAndResults, formatDuration, jsonHighlight
└── __tests__/
    ├── TraceViewer.test.ts
    ├── DiffViewer.test.ts
    └── trace-utils.test.ts
```

## Component Inventory (Svelte 5 — runes only)

### `TraceViewer.svelte`

```svelte
<script lang="ts">
  type Props = {
    orgId: string;
    evaluationId: string;
    /** Which (model, sample, run) trace to focus on. Selectable via TraceFilters. */
    initialFocus?: { modelId: string; sampleIndex: number; runIndex?: number };
    /** When true, the component subscribes to live updates via SSE. */
    live?: boolean;
  };

  let { orgId, evaluationId, initialFocus, live = true }: Props = $props();

  let trace = $state<TraceDocument | null>(null);
  let events = $state<TraceEventDocument[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  $effect(() => { /* initial fetch */ });
  $effect(() => { /* subscribe via subscribeToRunStream when live */ });
</script>
```

Behaviour:
- On mount, fetches trace + events from `GET /api/orgs/:orgId/evaluations/:evaluationId/trace?modelId=&sampleIndex=&runIndex=`.
- If `live`, subscribes to the SSE stream and appends incoming `TraceEvent`s.
- Auto-scrolls to the newest event when at the bottom; preserves scroll otherwise.
- Renders `TraceFilters`, `TraceTimeline`, and (if compare mode) `DiffViewer`.

### `TraceTimeline.svelte`

```svelte
<script lang="ts">
  type Props = {
    events: TraceEventDocument[];
    /** When true, group tool_call + tool_result into one step. */
    pairCallsAndResults?: boolean;
  };
</script>
```

- Renders ordered `TraceStep` items.
- Sticky time cursor at the left edge.
- Collapsible step groups (parent_step_id determines hierarchy).

### `TraceStep.svelte`

```svelte
<script lang="ts">
  type Props = {
    step: PairedTraceStep;        // = { call, result } | { single }
    onToggleExpand?: (id: string) => void;
  };
</script>
```

- Renders one of: `ToolCallCard` + `ToolResultCard`, `AgentMessageCard`, `ErrorCard`.
- Shows latency badge for paired steps.
- Click expands payload into a JSON tree (lazy-rendered).

### `DiffViewer.svelte`

```svelte
<script lang="ts">
  type Props = {
    expected: TraceEventDocument[];
    actual: TraceEventDocument[];
    mode: "ordered" | "flexible" | "dag";
  };
  let diff = $derived(diffTraces({ expected, actual, mode }));
</script>
```

- Side-by-side or unified view (toggle).
- Highlights: green = matched, red = missing/extra, amber = argument_mismatch, purple = order_mismatch.
- For `argument_mismatch`, renders a JSON-path-aware diff using `jsonHighlight` from `trace-utils`.
- Surfaces the computed `toolAccuracy` at the top.

### `TraceFilters.svelte`

```svelte
<script lang="ts">
  type Props = {
    modelOptions: Array<{ id: string; name: string }>;
    sampleCount: number;
    selectedModelId: string;
    selectedSampleIndex: number;
    onChange: (next: { modelId: string; sampleIndex: number }) => void;
  };
</script>
```

- Lets the user switch between (model, sample) combinations.
- Search input filters events by tool name or text within `agent_message`.

### `ToolCallCard` / `ToolResultCard` / `AgentMessageCard` / `ErrorCard`

Small presentational components. Each accepts `{ event: TraceEventDocument }`. No data fetching. Exposed for unit testing in isolation.

## Utility Module: `trace-utils.ts`

```ts
type PairedTraceStep =
  | { kind: "pair"; call: TraceEventDocument; result?: TraceEventDocument }
  | { kind: "message"; event: TraceEventDocument }
  | { kind: "error"; event: TraceEventDocument }
  | { kind: "state"; event: TraceEventDocument };

function pairCallsAndResults(events: TraceEventDocument[]): PairedTraceStep[];
function formatDuration(ms: number): string;
function jsonHighlight(value: unknown, highlightPaths?: string[]): string; // returns HTML
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `TraceViewer` | Svelte component | Top-level container for trace UI. |
| `TraceTimeline` | Svelte component | Vertical timeline. |
| `TraceStep` | Svelte component | Single step renderer. |
| `ToolCallCard` / `ToolResultCard` / `AgentMessageCard` / `ErrorCard` | Svelte components | Per-event-type presentational. |
| `DiffViewer` | Svelte component | Expected vs actual diff. |
| `TraceFilters` | Svelte component | Selection + search. |
| `pairCallsAndResults` / `formatDuration` / `jsonHighlight` | fn | Pure utilities. |

## Invariants

- All components use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`). No `$:` reactive declarations, no stores from Svelte 4.
- Components are presentation-only when possible; data fetching lives in `TraceViewer` and is passed down by props.
- No direct fetch to internal `/api/internal/*` routes from the UI.
- Long payloads (>16 KiB serialized) render a "View full payload" expander; never block the main thread.
- Live mode degrades gracefully: if SSE disconnects, the component shows a toast and falls back to polling every 5s.

## Test Coverage Goals

- `pairCallsAndResults`: unit-tests the matching by `call_id` and step_id hierarchy.
- `TraceViewer` mounts and renders fetched trace; appends live events to the timeline.
- `DiffViewer` computes `toolAccuracy` and renders one entry per `DiffEntry`.
- `DiffViewer` "ordered" mode flags an out-of-order pair; "flexible" mode does not.
