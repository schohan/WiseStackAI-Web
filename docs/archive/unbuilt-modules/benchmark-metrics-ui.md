# UI Module: benchmarks/metrics

> **Archived 2026-12-12.** Never built. It depends on the unbuilt `realtime`, `trace-metadata` and `metrics-aggregation` modules archived beside it, and on contract types removed with the Python execution plane on 2026-12-11. Benchmark traces today are written by the worker (`trace-recorder.ts`) and read through `GET /api/orgs/:orgId/benchmarks/:benchmarkId/traces`.

## Responsibility

Render aggregated **metrics dashboards, trends, and historical comparisons** for the org. Powered by `apps/control-plane/src/lib/modules/metrics-aggregation/`. This is the surface that turns "we ran 50 benchmarks" into "here is what changed and what to do about it" — the moat called out in `eval-requirements.md` §11.

## Position in the architecture

```
GET /api/orgs/:orgId/metrics?...           ──► MetricsDashboard.svelte
GET /api/orgs/:orgId/metrics/trend?...     ──► TrendChart.svelte
GET /api/orgs/:orgId/metrics/compare       ──► HistoricalComparison.svelte
```

Charts are SVG-rendered (no chart library dependency in MVP). A future swap to a charting library (e.g. uPlot) is allowed; component props stay stable.

## Dependencies

| Dependency | Use |
|------------|-----|
| `apps/control-plane/src/components/ui/` | `Card`, `Tabs`, `Select`, `Badge`, `Button` |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | Result type imports for typing fetched data |
| Tailwind v4 + theme tokens | Styling |
| `svelte` 5 (runes only) | Component runtime |

## Consumers

- `apps/control-plane/src/pages/app/dashboard.astro` — embeds `MetricsDashboard` for org-level overview.
- `apps/control-plane/src/pages/app/benchmarks/[benchmarkId].astro` — embeds `TrendChart` and `HistoricalComparison` per-benchmark context.
- `apps/control-plane/src/lib/features/benchmarks/ui/BenchmarkResultsDashboard.svelte` — embeds `HistoricalComparison` in a "vs previous run" tab.

## File Layout

```
apps/control-plane/src/lib/features/benchmarks/ui/metrics/
├── design.md                     # this file
├── MetricsDashboard.svelte       # top-level dashboard (cards + trend chart + ranked table)
├── TrendChart.svelte             # SVG line/area chart for time series of one metric
├── HistoricalComparison.svelte   # side-by-side run comparison table with deltas
├── ModelRankingTable.svelte      # top-N models for a scenario in a window
├── MetricCard.svelte             # single big-number card with sparkline
├── ParetoChart.svelte            # cost vs quality scatter; for §6.5 of UI flow
├── chart-utils.ts                # pure helpers: niceTicks, formatNumber, scaleLinear, makePath
└── __tests__/
    ├── TrendChart.test.ts
    ├── HistoricalComparison.test.ts
    └── chart-utils.test.ts
```

## Component Inventory (Svelte 5 — runes only)

### `MetricsDashboard.svelte`

```svelte
<script lang="ts">
  type Props = {
    orgId: string;
    initialScenarioId?: string;
    initialRange?: { from: string; to: string };
  };
</script>
```

- Top: 4 `MetricCard`s for tool_accuracy, completion_rate, task_success_rate, average latency.
- Middle: `TrendChart` for the selected metric across time.
- Bottom: `ModelRankingTable` for the selected scenario.
- All driven by query params (deep-linkable).

### `TrendChart.svelte`

```svelte
<script lang="ts">
  type Props = {
    series: Array<{
      modelId: string;
      modelName: string;
      points: Array<{ t: Date; value: number }>;
    }>;
    metricLabel: string;
    yMin?: number;
    yMax?: number;
    width?: number;     // default 720
    height?: number;    // default 240
  };
</script>
```

- SVG implementation using `chart-utils.scaleLinear` and `chart-utils.makePath`.
- Hover crosshair shows value at cursor.
- Legend toggles series visibility.
- Empty-state when `series.flatMap(s => s.points).length === 0`.

### `HistoricalComparison.svelte`

```svelte
<script lang="ts">
  type Props = {
    runA: MetricsRunDocument[];
    runB: MetricsRunDocument[];
    /** When omitted, the component computes diff via /api/orgs/:orgId/metrics/compare. */
    precomputed?: RunComparisonResult;
  };
</script>
```

- Two columns (A | B) with one row per (model × metric).
- Delta column: ▲ green / ▼ red / · neutral with absolute and percentage deltas.
- Sortable by absolute delta.

### `ModelRankingTable.svelte`

```svelte
<script lang="ts">
  type Props = {
    rows: RankedModelEntry[];     // returned by MetricsAggregationService.rankModels
    metric: string;
    onSelectModel?: (modelId: string) => void;
  };
</script>
```

- Sortable table with rank, model, provider, metric value, sample count, freshness badge.

### `MetricCard.svelte`

```svelte
<script lang="ts">
  type Props = {
    label: string;
    value: number | null;
    valueFormatter?: (n: number) => string;
    deltaPct?: number | null;
    sparkline?: Array<{ t: Date; value: number }>;
  };
</script>
```

- Big number + small sparkline + delta vs previous period.
- Uses `chart-utils.formatNumber` for default formatting.

### `ParetoChart.svelte`

```svelte
<script lang="ts">
  type Props = {
    points: Array<{ modelId: string; modelName: string; cost: number; quality: number }>;
    /** Highlight pareto-optimal points. */
    highlightFrontier?: boolean;
  };
</script>
```

- SVG scatter; X = cost, Y = quality.
- Tooltip on hover.
- Pareto frontier highlighted as a dashed line connecting non-dominated points.

## Utility Module: `chart-utils.ts`

```ts
function scaleLinear(domain: [number, number], range: [number, number]): (v: number) => number;
function niceTicks(min: number, max: number, count?: number): number[];
function formatNumber(n: number, opts?: { kind?: "percent" | "currency" | "duration"; digits?: number }): string;
function makePath(points: Array<{ x: number; y: number }>, kind?: "line" | "area"): string;
function paretoFrontier<T extends { cost: number; quality: number }>(points: T[]): T[];
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `MetricsDashboard` | Svelte component | Top-level dashboard. |
| `TrendChart` | Svelte component | SVG trend chart. |
| `HistoricalComparison` | Svelte component | Side-by-side run diff. |
| `ModelRankingTable` | Svelte component | Top-N models. |
| `MetricCard` | Svelte component | Single big-number card. |
| `ParetoChart` | Svelte component | Cost vs quality scatter. |
| `scaleLinear` / `niceTicks` / `formatNumber` / `makePath` / `paretoFrontier` | fn | Pure chart utilities. |

## Invariants

- Svelte 5 runes only — no Svelte 4 stores or `$:` reactive declarations.
- Charts are SVG, computed deterministically from props — easy to snapshot-test.
- No charting library dependency in MVP; `chart-utils.ts` is small and unit-tested.
- Components never call `/api/internal/*`; only `/api/orgs/:orgId/metrics/...`.
- All numeric formatting goes through `formatNumber` so locale and unit handling stays consistent.

## Test Coverage Goals

- `chart-utils.scaleLinear`: maps domain endpoints exactly.
- `chart-utils.niceTicks`: returns 5–8 ticks for varied ranges; never returns NaN.
- `chart-utils.paretoFrontier`: classic 2D pareto on synthetic points.
- `TrendChart` renders empty-state with no data.
- `HistoricalComparison` shows ▲ for improved metrics, ▼ for regressed.
