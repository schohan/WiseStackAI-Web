<script lang="ts">
  import type { PresetDefinition } from "../lib/stack-analyzer-types.js";

  let { preset, isCustom = false, onSelect } = $props();

  function handleAction() {
    if (preset?.metadata.preset_id && onSelect) {
      onSelect(preset.metadata.preset_id);
    }
  }
</script>

{#if preset}
  <article
    class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 shadow-sm hover:shadow-md transition-shadow"
  >
    <div class="flex flex-col h-full">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
        {preset.metadata.name}
      </h3>
      <p class="mt-2 text-sm text-gray-600 dark:text-gray-400 flex-grow">
        {preset.metadata.description}
      </p>
      {#if preset.metadata.recommended_for}
        <p class="mt-2">
          <span
            class="inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:text-blue-300"
          >
            Best for: {preset.metadata.recommended_for}
          </span>
        </p>
      {/if}
      {#if isCustom}
        <span
          class="mt-2 inline-flex w-fit items-center rounded-full bg-amber-100 dark:bg-amber-900/40 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300"
        >
          My preset
        </span>
      {/if}
      <div class="mt-4 flex gap-2">
        <button
          type="button"
          class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          onclick={handleAction}
        >
          Use preset
        </button>
        <button
          type="button"
          class="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600"
          onclick={handleAction}
        >
          Customize
        </button>
      </div>
    </div>
  </article>
{/if}
