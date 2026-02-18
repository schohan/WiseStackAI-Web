<script lang="ts">
  import { WORKLOAD_TYPES } from "../../lib/analyze-workflows.js";
  import type { WorkloadId } from "../../lib/analyze-workflows.js";

  let { selectedId = $bindable(null as WorkloadId | null), onSelect } = $props<{
    selectedId?: WorkloadId | null;
    onSelect?: (id: WorkloadId) => void;
  }>();

  const icons: Record<string, string> = {
    summarization: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    rag: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
    agentic: "M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
    chat: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
    classification: "M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z",
    semantic_search: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10",
    multimodal: "M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z",
  };

  function handleClick(id: WorkloadId) {
    selectedId = id;
    onSelect?.(id);
  }
</script>

<div class="analyze-section-header">
  <h2 class="analyze-section-title">What are you building?</h2>
  <p class="analyze-section-subtitle">Select your primary workload type. You’ll see ranked models instantly.</p>
</div>

<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
  {#each WORKLOAD_TYPES as w}
    {@const isSelected = selectedId === w.id}
    <button
      type="button"
      class="analyze-card--workload {isSelected ? 'analyze-card--workload-selected' : ''}"
      onclick={() => handleClick(w.id)}
      aria-pressed={isSelected}
    >
      <div class="w-12 h-12 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center mb-3 text-indigo-600 dark:text-indigo-400">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d={icons[w.id] ?? icons.chat} />
        </svg>
      </div>
      <span class="font-semibold text-slate-900 dark:text-white">{w.label}</span>
      <span class="mt-1 text-sm text-slate-500 dark:text-slate-400">{w.description}</span>
    </button>
  {/each}
</div>
