<script lang="ts">
  import type { ExplainableMatch, RuleEvaluation } from "../../lib/stack-analyzer-types.js";

  type ViewFormat = "table" | "cards" | "list";

  let {
    items = [],
    viewFormat = $bindable("table" as ViewFormat),
    showRank = true,
    onViewDetails,
  } = $props<{
    items: ExplainableMatch[];
    viewFormat?: ViewFormat;
    showRank?: boolean;
    onViewDetails?: (match: ExplainableMatch) => void;
  }>();

  function badges(match: ExplainableMatch): { label: string; badgeClass: string }[] {
    const out: { label: string; badgeClass: string }[] = [];
    const rules = [
      ...(match.provider_evaluation?.rule_evaluations ?? []),
      ...(match.model_evaluation?.rule_evaluations ?? []),
    ];
    if (rules.some((r: RuleEvaluation) => r.category === "reliability" && r.decision === "pass")) {
      out.push({ label: "Meets SLA", badgeClass: "badge--success" });
    }
    if (rules.some((r: RuleEvaluation) => r.category === "security_compliance" && r.decision === "pass")) {
      out.push({ label: "Zero retention", badgeClass: "badge--primary" });
    }
    if (rules.some((r: RuleEvaluation) => r.rule_id === "reasoning" && r.decision === "pass")) {
      out.push({ label: "Agent-ready", badgeClass: "badge--warning" });
    }
    return out;
  }

  function rankClass(rank: number): string {
    if (rank === 1) return "analyze-card--leaderboard-rank-1";
    if (rank === 2) return "analyze-card--leaderboard-rank-2";
    if (rank === 3) return "analyze-card--leaderboard-rank-3";
    return "";
  }

  /** Provider count per model_id (how many providers offer this model) */
  const providerCountByModel = $derived(
    (() => {
      const byModel: Record<string, Set<string>> = {};
      for (const m of items) {
        if (!byModel[m.model_id]) byModel[m.model_id] = new Set();
        byModel[m.model_id].add(m.provider_id);
      }
      const out: Record<string, number> = {};
      for (const [id, set] of Object.entries(byModel)) {
        out[id] = set.size;
      }
      return out;
    })()
  );

  function formatPrice(n: number | undefined): string {
    if (n == null) return "—";
    return `$${n.toFixed(2)}/M`;
  }

  function formatContext(n: number | undefined): string {
    if (n == null) return "—";
    if (n >= 1000) return `${(n / 1000).toFixed(0)}K`;
    return String(n);
  }

  function formatSpeed(match: ExplainableMatch): string {
    if (match.speed_tok_per_sec != null) return `${match.speed_tok_per_sec} tok/s`;
    if (match.latency_ms != null) return `${match.latency_ms} ms p95`;
    return "—";
  }

  function modelLabel(m: ExplainableMatch): string {
    return m.model_display_name ?? m.model_id;
  }

  function providerLabel(m: ExplainableMatch): string {
    return m.provider_display_name ?? m.provider_id;
  }
</script>

<div class="space-y-4">
  <!-- View format toggle -->
  <div class="flex flex-wrap items-center justify-end gap-2">
    <span class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-1">View</span>
    <div class="model-view-view-toggle" role="tablist" aria-label="View format">
      <button
        type="button"
        role="tab"
        aria-selected={viewFormat === "table"}
        class="model-view-view-btn {viewFormat === 'table' ? 'model-view-view-btn--active' : 'model-view-view-btn--inactive'}"
        onclick={() => (viewFormat = "table")}
      >
        Table
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewFormat === "cards"}
        class="model-view-view-btn {viewFormat === 'cards' ? 'model-view-view-btn--active' : 'model-view-view-btn--inactive'}"
        onclick={() => (viewFormat = "cards")}
      >
        Cards
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewFormat === "list"}
        class="model-view-view-btn {viewFormat === 'list' ? 'model-view-view-btn--active' : 'model-view-view-btn--inactive'}"
        onclick={() => (viewFormat = "list")}
      >
        List
      </button>
    </div>
  </div>

  {#if items.length === 0}
    <div class="analyze-section rounded-xl border border-dashed border-slate-300 dark:border-gray-600 p-12 text-center">
      <p class="text-slate-600 dark:text-slate-400">No models to show. Adjust your workload or filters.</p>
    </div>
  {:else if viewFormat === "table"}
    <div class="model-view-table-wrap">
      <table class="model-view-table">
        <thead>
          <tr>
            {#if showRank}
              <th scope="col">#</th>
            {/if}
            <th scope="col">Model</th>
            <th scope="col">Provider</th>
            <th scope="col">Quality</th>
            <th scope="col">Best Price</th>
            <th scope="col">Top Speed</th>
            <th scope="col">Max Context</th>
            <th scope="col">Providers</th>
            <th scope="col">Tags</th>
            <th scope="col" class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {#each items as match, i}
            {@const rank = i + 1}
            {@const b = badges(match)}
            {@const providerCount = providerCountByModel[match.model_id] ?? 1}
            <tr>
              {#if showRank}
                <td class="font-semibold text-slate-900 dark:text-white tabular-nums">{rank}</td>
              {/if}
              <td class="font-medium text-slate-900 dark:text-white whitespace-nowrap">{modelLabel(match)}</td>
              <td class="font-medium text-slate-800 dark:text-slate-200">{providerLabel(match)}</td>
              <td class="tabular-nums text-slate-700 dark:text-slate-300">
                {match.final_score != null ? match.final_score.toFixed(1) : "—"}
              </td>
              <td class="tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {formatPrice(match.price_per_million)}
              </td>
              <td class="tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap text-sm">
                {formatSpeed(match)}
              </td>
              <td class="tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {formatContext(match.context_window)}
              </td>
              <td class="tabular-nums text-slate-600 dark:text-slate-400">
                {providerCount} {providerCount === 1 ? "provider" : "providers"}
              </td>
              <td>
                <div class="flex flex-wrap gap-1">
                  {#each b as { label, badgeClass }}
                    <span class="badge {badgeClass}">{label}</span>
                  {/each}
                  {#if b.length === 0}
                    <span class="text-slate-400 dark:text-slate-500 text-xs">—</span>
                  {/if}
                </div>
              </td>
              <td class="text-right whitespace-nowrap">
                <button type="button" class="btn-ghost text-sm py-1.5" onclick={() => onViewDetails?.(match)}>
                  Compare
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if viewFormat === "cards"}
    <ul class="space-y-4" role="list">
      {#each items as match, i}
        {@const rank = i + 1}
        {@const rClass = rankClass(rank)}
        <li>
          <article class="analyze-card analyze-card--leaderboard">
            <div class="flex gap-4">
              <div class="analyze-card--leaderboard-rank {rClass}">{rank}</div>
              <div class="flex-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-lg font-semibold text-slate-900 dark:text-white">
                    {modelLabel(match)} — {providerLabel(match)}
                  </h3>
                  {#if showRank && rank <= 3}
                    <span class="badge badge--primary">#{rank}</span>
                  {/if}
                </div>
                <p class="mt-2 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{match.summary}</p>
                <div class="mt-3 flex flex-wrap gap-2">
                  {#each badges(match) as { label, badgeClass }}
                    <span class="badge {badgeClass}">{label}</span>
                  {/each}
                  <button type="button" class="btn-ghost text-sm py-1.5" onclick={() => onViewDetails?.(match)}>
                    View details
                  </button>
                </div>
              </div>
            </div>
          </article>
        </li>
      {/each}
    </ul>
  {:else}
    <!-- Compact list -->
    <ul class="divide-y divide-slate-200 dark:divide-gray-700 rounded-xl border border-slate-200/80 dark:border-gray-700/80 overflow-hidden bg-white dark:bg-gray-900/80" role="list">
      {#each items as match, i}
        {@const rank = i + 1}
        <li class="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/80 transition-colors">
          {#if showRank}
            <span class="w-6 text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">{rank}</span>
          {/if}
          <span class="font-medium text-slate-900 dark:text-white min-w-20">{modelLabel(match)}</span>
          <span class="font-medium text-slate-800 dark:text-slate-200 min-w-24">{providerLabel(match)}</span>
          <span class="tabular-nums text-sm text-slate-600 dark:text-slate-400">
            {match.final_score != null ? match.final_score.toFixed(3) : "—"}
          </span>
          <span class="flex-1 min-w-0 text-sm text-slate-500 dark:text-slate-400 truncate max-w-md" title={match.summary}>
            {match.summary}
          </span>
          <button type="button" class="btn-ghost text-sm py-1 shrink-0" onclick={() => onViewDetails?.(match)}>
            Details
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
