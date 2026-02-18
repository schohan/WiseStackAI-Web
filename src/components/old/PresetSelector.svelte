<script lang="ts">
  import PresetCard from "./PresetCard.svelte";
  import type {
    PresetDefinition,
    SavedAnalysisResult,
  } from "../lib/stack-analyzer-types.js";

  let {
    publicPresets = [],
    customPresets = [],
    savedResults = [],
    onSelectPreset,
    onLoadSavedResult,
    onDeletePreset,
  } = $props();

  function formatDate(isoString: string): string {
    try {
      return new Date(isoString).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoString;
    }
  }
</script>

<div class="space-y-8">
  <section>
    <p class="text-gray-600 dark:text-gray-400 mb-4">
      Choose a preset to get started, or build your filter from scratch.
    </p>

    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <!-- Build from scratch -->
      <button
        type="button"
        class="w-full rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/50 p-5 flex flex-col justify-center items-center min-h-[180px] hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer text-left"
        onclick={() => onSelectPreset?.(null)}
      >
        <span
          class="text-4xl text-gray-400 dark:text-gray-500 mb-2"
          aria-hidden="true">+</span
        >
        <span class="text-lg font-semibold text-gray-700 dark:text-gray-300"
          >Build from scratch</span
        >
        <span class="text-sm text-gray-500 dark:text-gray-400 mt-1"
          >Define your own filters</span
        >
      </button>

      <!-- Public presets -->
      {#each publicPresets as preset (preset.metadata.preset_id)}
        <PresetCard
          {preset}
          isCustom={false}
          onSelect={(id: string) => onSelectPreset?.(id)}
        />
      {/each}

      <!-- Custom presets -->
      {#each customPresets as preset (preset.metadata.preset_id)}
        <PresetCard
          {preset}
          isCustom={true}
          onSelect={(id: string) => onSelectPreset?.(id)}
          onDelete={onDeletePreset}
        />
      {/each}
    </div>
  </section>

  {#if savedResults.length > 0}
    <section>
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Saved analysis results
      </h3>
      <div class="space-y-3">
        {#each savedResults as saved (saved.id)}
          <button
            type="button"
            class="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-left hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors"
            onclick={() => onLoadSavedResult?.(saved)}
          >
            <div class="flex items-start justify-between gap-4">
              <div class="flex-1 min-w-0">
                <p class="font-medium text-gray-900 dark:text-white truncate">
                  {saved.name}
                </p>
                {#if saved.description}
                  <p
                    class="text-sm text-gray-500 dark:text-gray-400 mt-1 line-clamp-2"
                  >
                    {saved.description}
                  </p>
                {/if}
                <p class="text-xs text-gray-400 dark:text-gray-500 mt-2">
                  {saved.results.length} result{saved.results.length === 1
                    ? ""
                    : "s"} · Saved {formatDate(saved.updated_at)}
                </p>
              </div>
              <span
                class="text-indigo-600 dark:text-indigo-400 text-sm font-medium shrink-0"
                >Load</span
              >
            </div>
          </button>
        {/each}
      </div>
    </section>
  {/if}
</div>
