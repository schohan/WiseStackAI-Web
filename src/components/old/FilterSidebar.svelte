<script lang="ts">
  import type { AIStackFilter } from "../lib/stack-analyzer-types.js";

  const MODALITY_OPTIONS = ["text", "image", "audio", "video", "code", "embedding"];
  const USAGE_STYLE_OPTIONS = [
    { id: "summarization", label: "Summarization" },
    { id: "reasoning", label: "Reasoning / Agents" },
    { id: "coding", label: "Coding" },
    { id: "conversation", label: "Conversation" },
    { id: "classification", label: "Classification" },
    { id: "search_rag", label: "Search / RAG" },
  ];

  let {
    filter,
    onFilterChange,
    onRerun,
    onHide,
    onEditFullFilters,
    loading = false,
  }: {
    filter: AIStackFilter;
    onFilterChange: (filter: AIStackFilter) => void;
    onRerun: () => void;
    onHide: () => void;
    onEditFullFilters: () => void;
    loading?: boolean;
  } = $props();

  let localFilter = $state<AIStackFilter>(JSON.parse(JSON.stringify(filter)));
  let advancedOpen = $state(false);
  let hasChanges = $state(false);

  $effect(() => {
    localFilter = JSON.parse(JSON.stringify(filter));
    hasChanges = false;
  });

  function emit() {
    hasChanges = true;
    onFilterChange(localFilter);
  }

  function setCost(partial: Partial<NonNullable<AIStackFilter["cost"]>>) {
    localFilter.cost = { ...localFilter.cost, ...partial };
    emit();
  }

  function setModality(partial: Partial<NonNullable<AIStackFilter["modality"]>>) {
    localFilter.modality = { ...localFilter.modality, ...partial };
    emit();
  }

  function toggleModality(modality: string) {
    const current = localFilter.modality?.supported_modalities ?? [];
    const next = current.includes(modality)
      ? current.filter((m) => m !== modality)
      : [...current, modality];
    setModality({ supported_modalities: next });
  }

  function setModelCapability(partial: Partial<NonNullable<AIStackFilter["model_capability"]>>) {
    localFilter.model_capability = { ...localFilter.model_capability, ...partial };
    emit();
  }

  function toggleUsageStyle(style: string) {
    const current = localFilter.model_capability?.usage_styles ?? [];
    const next = current.includes(style)
      ? current.filter((s) => s !== style)
      : [...current, style];
    setModelCapability({ usage_styles: next });
  }

  function setReliability(partial: Partial<NonNullable<AIStackFilter["reliability"]>>) {
    localFilter.reliability = { ...localFilter.reliability, ...partial };
    emit();
  }

  function setSecurity(partial: Partial<NonNullable<AIStackFilter["security_compliance"]>>) {
    localFilter.security_compliance = { ...localFilter.security_compliance, ...partial };
    emit();
  }

  function setPerformance(partial: Partial<NonNullable<AIStackFilter["performance"]>>) {
    localFilter.performance = { ...localFilter.performance, ...partial };
    emit();
  }

  function handleRerun() {
    hasChanges = false;
    onRerun();
  }
</script>

<div class="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
  <!-- Header -->
  <div class="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
    <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Filters</h3>
    <button
      type="button"
      class="hidden lg:inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
      onclick={onHide}
      title="Hide sidebar"
    >
      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
      </svg>
      Hide
    </button>
  </div>

  <div class="p-4 space-y-5 max-h-[calc(100vh-200px)] overflow-y-auto">
    <!-- Essential Filters -->
    <div class="space-y-4">
      <div class="flex items-center gap-2">
        <div class="h-1 w-1 rounded-full bg-indigo-500"></div>
        <span class="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
          Essential
        </span>
      </div>

      <!-- Cost -->
      <div>
        <label
          for="sidebar-max-cost"
          class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
        >
          Max cost per 1M tokens
        </label>
        <div class="relative">
          <span class="absolute left-3 top-2 text-gray-500 dark:text-gray-400 text-sm">$</span>
          <input
            id="sidebar-max-cost"
            type="number"
            min="0"
            step="0.01"
            placeholder="e.g., 10.00"
            class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm pl-7 pr-12 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400"
            value={localFilter.cost?.max_cost_per_million_tokens_usd ?? ""}
            oninput={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value;
              setCost({
                max_cost_per_million_tokens_usd: v === "" ? undefined : Number(v),
              });
            }}
          />
          <span class="absolute right-3 top-2 text-gray-500 dark:text-gray-400 text-xs">/1M</span>
        </div>
      </div>

      <!-- Modality -->
      <div>
        <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Modality
        </span>
        <div class="flex flex-wrap gap-1.5">
          {#each MODALITY_OPTIONS as modality}
            <button
              type="button"
              class="px-2 py-1 text-xs rounded-md border transition-colors
                {localFilter.modality?.supported_modalities?.includes(modality)
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-indigo-400'}"
              onclick={() => toggleModality(modality)}
            >
              {modality}
            </button>
          {/each}
        </div>
      </div>

      <!-- Usage Style -->
      <div>
        <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Usage Style
        </span>
        <div class="flex flex-wrap gap-1.5">
          {#each USAGE_STYLE_OPTIONS as style}
            <button
              type="button"
              class="px-2 py-1 text-xs rounded-md border transition-colors
                {localFilter.model_capability?.usage_styles?.includes(style.id)
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-indigo-400'}"
              onclick={() => toggleUsageStyle(style.id)}
            >
              {style.label}
            </button>
          {/each}
        </div>
      </div>
    </div>

    <!-- Advanced Filters (collapsible) -->
    <div class="border-t border-gray-200 dark:border-gray-700 pt-4">
      <button
        type="button"
        class="flex items-center gap-2 w-full text-left"
        onclick={() => (advancedOpen = !advancedOpen)}
      >
        <svg
          class="w-4 h-4 text-gray-500 dark:text-gray-400 transition-transform duration-200 {advancedOpen ? 'rotate-180' : ''}"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
        <span class="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
          Advanced
        </span>
      </button>

      {#if advancedOpen}
        <div class="mt-4 space-y-4">
          <!-- Reliability -->
          <div>
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Reliability
            </span>
            <div class="space-y-2">
              <div class="flex items-center gap-2">
                <label for="sidebar-min-sla" class="text-xs text-gray-600 dark:text-gray-400 w-16">Min SLA</label>
                <input
                  id="sidebar-min-sla"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="block w-20 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-2 py-1 text-sm"
                  value={localFilter.reliability?.min_sla_percent ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setReliability({
                      min_sla_percent: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="text-xs text-gray-500">%</span>
              </div>
              <label class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  class="h-3.5 w-3.5 rounded text-indigo-600"
                  checked={localFilter.reliability?.multi_region_required ?? false}
                  onchange={(e) =>
                    setReliability({
                      multi_region_required: (e.currentTarget as HTMLInputElement).checked,
                    })}
                />
                Multi-region
              </label>
              <label class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  class="h-3.5 w-3.5 rounded text-indigo-600"
                  checked={localFilter.reliability?.enterprise_sla_required ?? false}
                  onchange={(e) =>
                    setReliability({
                      enterprise_sla_required: (e.currentTarget as HTMLInputElement).checked,
                    })}
                />
                Enterprise SLA
              </label>
            </div>
          </div>

          <!-- Security -->
          <div>
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Security
            </span>
            <label class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                class="h-3.5 w-3.5 rounded text-indigo-600"
                checked={localFilter.security_compliance?.zero_data_retention_required ?? false}
                onchange={(e) =>
                  setSecurity({
                    zero_data_retention_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              Zero data retention
            </label>
          </div>

          <!-- Performance -->
          <div>
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Performance
            </span>
            <div class="space-y-2">
              <div class="flex items-center gap-2">
                <label for="sidebar-max-latency" class="text-xs text-gray-600 dark:text-gray-400 w-16">Max P95</label>
                <input
                  id="sidebar-max-latency"
                  type="number"
                  min="0"
                  class="block w-20 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-2 py-1 text-sm"
                  value={localFilter.performance?.max_p95_latency_ms ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setPerformance({
                      max_p95_latency_ms: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="text-xs text-gray-500">ms</span>
              </div>
              <label class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  class="h-3.5 w-3.5 rounded text-indigo-600"
                  checked={localFilter.performance?.streaming_required ?? false}
                  onchange={(e) =>
                    setPerformance({
                      streaming_required: (e.currentTarget as HTMLInputElement).checked,
                    })}
                />
                Streaming required
              </label>
            </div>
          </div>

          <button
            type="button"
            class="w-full mt-3 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600 flex items-center justify-center gap-2"
            onclick={onEditFullFilters}
          >
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit full filters
          </button>
        </div>
      {/if}
    </div>
  </div>

  <!-- Footer with actions -->
  <div class="px-4 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 space-y-2">
    <button
      type="button"
      class="w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      onclick={handleRerun}
      disabled={loading}
    >
      {#if loading}
        <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        Running...
      {:else}
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
        Re-run Analysis
      {/if}
    </button>
    {#if hasChanges}
      <p class="text-xs text-amber-600 dark:text-amber-400 text-center">
        Filters changed. Click to update results.
      </p>
    {/if}
  </div>
</div>
