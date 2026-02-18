<script lang="ts">
  import PresetSelector from "./PresetSelector.svelte";
  import FilterBuilder from "./FilterBuilder.svelte";
  import AnalysisResultsList from "./AnalysisResultsList.svelte";
  import SavePresetModal from "./SavePresetModal.svelte";
  import SaveResultsModal from "./SaveResultsModal.svelte";
  import WhyThisModelModal from "./WhyThisModelModal.svelte";
  import FilterSidebar from "./FilterSidebar.svelte";
  import {
    PUBLIC_PRESETS,
    PRESET_BY_ID,
  } from "../lib/stack-analyzer-presets.js";
  import {
    analyze,
    getCustomPresets,
    saveCustomPreset,
    deleteCustomPreset,
    getSavedResults,
    saveAnalysisResult,
  } from "../lib/stack-analyzer-api.js";
  import type {
    AIStackFilter,
    PresetDefinition,
    ExplainableMatch,
    SavedAnalysisResult,
  } from "../lib/stack-analyzer-types.js";

  type Mode = "preset-picker" | "filter-builder" | "results";

  let mode = $state<Mode>("preset-picker");
  let selectedPreset = $state<PresetDefinition | null>(null);
  let filter = $state<AIStackFilter>({});
  let results = $state<ExplainableMatch[]>([]);
  let customPresets = $state<PresetDefinition[]>([]);
  let savedResults = $state<SavedAnalysisResult[]>([]);
  let savePresetOpen = $state(false);
  let saveResultsOpen = $state(false);
  let whyThisModelMatch = $state<ExplainableMatch | null>(null);
  let analysisLoading = $state(false);
  let analysisError = $state<string | null>(null);
  let presetSaving = $state(false);
  let resultsSaving = $state(false);
  let sidebarOpen = $state(true); // Sidebar visible by default on desktop

  async function loadCustomPresets() {
    try {
      customPresets = await getCustomPresets();
    } catch {
      customPresets = [];
    }
  }

  async function loadSavedResults() {
    try {
      savedResults = await getSavedResults();
    } catch {
      savedResults = [];
    }
  }

  function onSelectPreset(presetId: string | null) {
    if (!presetId) {
      selectedPreset = null;
      filter = {};
    } else {
      const preset =
        PRESET_BY_ID[presetId] ??
        customPresets.find((p) => p.metadata.preset_id === presetId);
      if (preset) {
        selectedPreset = preset;
        filter = JSON.parse(JSON.stringify(preset.filter_template));
      }
    }
    mode = "filter-builder";
  }

  function onFilterChange(f: AIStackFilter) {
    filter = f;
  }

  async function onRunAnalysis() {
    analysisError = null;
    analysisLoading = true;
    try {
      results = await analyze(filter);
      mode = "results";
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      analysisError = e instanceof Error ? e.message : String(e);
    } finally {
      analysisLoading = false;
    }
  }

  function onSavePreset() {
    savePresetOpen = true;
  }

  async function onSavePresetSubmit(
    name: string,
    description: string,
    targetUseCase: string,
  ) {
    const preset: PresetDefinition = {
      metadata: {
        preset_id: `custom_${crypto.randomUUID().slice(0, 8)}`,
        name,
        description,
        target_use_case: targetUseCase,
      },
      filter_template: JSON.parse(JSON.stringify(filter)),
    };
    presetSaving = true;
    try {
      await saveCustomPreset(preset);
      await loadCustomPresets();
      savePresetOpen = false;
    } catch (e) {
      console.error("Failed to save preset:", e);
    } finally {
      presetSaving = false;
    }
  }

  async function onDeletePreset(presetId: string) {
    if (
      !confirm(
        "Are you sure you want to delete this preset? This action cannot be undone.",
      )
    ) {
      return;
    }

    try {
      await deleteCustomPreset(presetId);
      await loadCustomPresets();

      // If we deleted the currently selected preset, clear selection
      if (selectedPreset?.metadata.preset_id === presetId) {
        selectedPreset = null;
        filter = {};
      }
    } catch (e) {
      console.error("Failed to delete preset:", e);
      analysisError = "Failed to delete preset. Please try again.";
    }
  }

  function onSaveResults() {
    saveResultsOpen = true;
  }

  async function onSaveResultsSubmit(name: string, description: string) {
    resultsSaving = true;
    try {
      await saveAnalysisResult({
        name,
        description: description || undefined,
        filter: JSON.parse(JSON.stringify(filter)),
        results: JSON.parse(JSON.stringify(results)),
      });
      await loadSavedResults();
      saveResultsOpen = false;
    } catch (e) {
      console.error("Failed to save results:", e);
    } finally {
      resultsSaving = false;
    }
  }

  function onLoadSavedResult(saved: SavedAnalysisResult) {
    filter = JSON.parse(JSON.stringify(saved.filter));
    results = JSON.parse(JSON.stringify(saved.results));
    mode = "results";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function onWhyThisModel(match: ExplainableMatch) {
    whyThisModelMatch = match;
  }

  function onBackToPresets() {
    mode = "preset-picker";
    selectedPreset = null;
    filter = {};
    results = [];
  }

  function onBackToFilters() {
    mode = "filter-builder";
    results = [];
  }

  $effect(() => {
    if (mode === "preset-picker") {
      loadCustomPresets();
      loadSavedResults();
    }
  });
</script>

<div class="min-h-[480px]">
  {#if mode === "preset-picker"}
    <PresetSelector
      publicPresets={PUBLIC_PRESETS}
      {customPresets}
      {savedResults}
      {onSelectPreset}
      {onLoadSavedResult}
      {onDeletePreset}
    />
  {:else if mode === "filter-builder"}
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-xl font-semibold text-gray-900 dark:text-white">
          {selectedPreset ? selectedPreset.metadata.name : "Build your filter"}
        </h2>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
            onclick={onBackToPresets}
          >
            Change preset
          </button>
          <button
            type="button"
            class="rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
            onclick={onSavePreset}
          >
            Save as preset
          </button>
        </div>
      </div>
      <FilterBuilder
        initialFilter={filter}
        {onFilterChange}
        {onRunAnalysis}
        {analysisLoading}
        {analysisError}
      />
    </div>
  {:else}
    <!-- Results mode with sidebar layout -->
    <div class="flex flex-col lg:flex-row gap-6">
      <!-- Mobile toggle for sidebar -->
      <div class="lg:hidden flex items-center justify-between mb-2">
        <h2 class="text-xl font-semibold text-gray-900 dark:text-white">
          Analysis results
        </h2>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
          onclick={() => (sidebarOpen = !sidebarOpen)}
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
          </svg>
          {sidebarOpen ? 'Hide Filters' : 'Show Filters'}
        </button>
      </div>

      <!-- Sidebar (Filter panel) -->
      {#if sidebarOpen}
        <aside class="w-full lg:w-80 xl:w-96 flex-shrink-0 lg:sticky lg:top-4 lg:self-start">
          <FilterSidebar
            {filter}
            onFilterChange={onFilterChange}
            onRerun={onRunAnalysis}
            onHide={() => (sidebarOpen = false)}
            onEditFullFilters={onBackToFilters}
            loading={analysisLoading}
          />
        </aside>
      {/if}

      <!-- Main results area -->
      <div class="flex-1 min-w-0">
        <div class="space-y-4">
          <!-- Desktop header (hidden on mobile since we show it above) -->
          <div class="hidden lg:flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-3">
              {#if !sidebarOpen}
                <button
                  type="button"
                  class="inline-flex items-center gap-2 rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
                  onclick={() => (sidebarOpen = true)}
                  title="Show filters"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                  </svg>
                  Filters
                </button>
              {/if}
              <h2 class="text-xl font-semibold text-gray-900 dark:text-white">
                Analysis results
              </h2>
              <span class="text-sm text-gray-500 dark:text-gray-400">
                ({results.length} match{results.length !== 1 ? 'es' : ''})
              </span>
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                class="rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
                onclick={onBackToPresets}
              >
                New analysis
              </button>
              <button
                type="button"
                class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
                onclick={onSaveResults}
              >
                Save results
              </button>
            </div>
          </div>

          <!-- Mobile action buttons -->
          <div class="lg:hidden flex gap-2 justify-end">
            <button
              type="button"
              class="rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
              onclick={onBackToPresets}
            >
              New analysis
            </button>
            <button
              type="button"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
              onclick={onSaveResults}
            >
              Save results
            </button>
          </div>

          <AnalysisResultsList {results} {onWhyThisModel} />
        </div>
      </div>
    </div>
  {/if}
</div>

<SavePresetModal
  isOpen={savePresetOpen}
  onClose={() => (savePresetOpen = false)}
  onSave={onSavePresetSubmit}
/>

<SaveResultsModal
  isOpen={saveResultsOpen}
  onClose={() => (saveResultsOpen = false)}
  onSave={onSaveResultsSubmit}
  saving={resultsSaving}
/>

{#if whyThisModelMatch}
  <WhyThisModelModal
    match={whyThisModelMatch}
    onClose={() => (whyThisModelMatch = null)}
  />
{/if}
