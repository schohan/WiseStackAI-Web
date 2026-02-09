<script lang="ts">
  import type { ExplainableMatch } from "../../lib/stack-analyzer-types.js";

  let {
    items = [],
    selectedIds = $bindable([]),
    scenario = $bindable("base"),
    onBack,
    onExport,
  } = $props<{
    items: ExplainableMatch[];
    selectedIds?: string[];
    scenario?: "base" | "2x" | "50pct_docs" | "region_change";
    onBack?: () => void;
    onExport?: () => void;
  }>();

  const scenarioLabels: Record<string, string> = {
    base: "Current",
    "2x": "+2× usage",
    "50pct_docs": "+50% docs",
    region_change: "Region change",
  };

  const toKey = (m: ExplainableMatch) => `${m.provider_id}:${m.model_id}`;
  const selected = $derived(items.filter((m) => selectedIds.includes(toKey(m))).slice(0, 3));

  function toggle(match: ExplainableMatch) {
    const key = toKey(match);
    if (selectedIds.includes(key)) {
      selectedIds = selectedIds.filter((id) => id !== key);
    } else if (selectedIds.length < 3) {
      selectedIds = [...selectedIds, key];
    }
  }
</script>

<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
  <div>
    <h2 class="analyze-section-title">Compare models</h2>
    <p class="analyze-section-subtitle">Select up to 3 to compare side-by-side. Use scenario toggles to see cost/latency impact.</p>
  </div>
  <div class="flex gap-2">
    <button type="button" class="btn-secondary" onclick={onBack}>Back to results</button>
    <button type="button" class="btn-primary" onclick={onExport}>Export</button>
  </div>
</div>

<div class="mb-6">
  <label class="analyze-label mb-2 block">Scenario</label>
  <div class="flex flex-wrap gap-2">
    {#each Object.entries(scenarioLabels) as [value, label]}
      <button
        type="button"
        class="badge {scenario === value ? 'badge--primary' : 'badge--neutral'} cursor-pointer"
        onclick={() => (scenario = value)}
      >
        {label}
      </button>
    {/each}
  </div>
</div>

{#if selected.length === 0}
  <div class="analyze-section rounded-xl border border-dashed border-slate-300 dark:border-gray-600 p-8 text-center">
    <p class="text-slate-600 dark:text-slate-400 mb-4">Select up to 3 models from the list below to compare.</p>
    <ul class="flex flex-wrap justify-center gap-2">
      {#each items.slice(0, 8) as m}
        <li>
          <button
            type="button"
            class="btn-secondary text-sm py-1.5"
            onclick={() => toggle(m)}
          >
            {m.provider_id} / {m.model_id}
          </button>
        </li>
      {/each}
    </ul>
  </div>
{:else}
  <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
    {#each selected as m}
      <div class="analyze-card analyze-card--leaderboard p-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h3 class="font-semibold text-slate-900 dark:text-white">{m.provider_id} — {m.model_id}</h3>
            <p class="mt-1 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{m.summary}</p>
          </div>
          <button
            type="button"
            class="btn-ghost text-sm py-1"
            onclick={() => toggle(m)}
            aria-label="Remove from comparison"
          >
            Remove
          </button>
        </div>
        {#if scenario !== "base"}
          <p class="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Scenario “{scenarioLabels[scenario]}”: estimated impact applied (mock).
          </p>
        {/if}
      </div>
    {/each}
  </div>
  <p class="mt-4 text-sm text-slate-500 dark:text-slate-400">
    Add more from results: go back and select “Compare models” after choosing models.
  </p>
{/if}
