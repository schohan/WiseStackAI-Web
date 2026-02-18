<script lang="ts">
  let { isOpen = false, onClose, onSave, saving = false } = $props();

  let name = $state("");
  let description = $state("");

  function reset() {
    name = "";
    description = "";
  }

  function handleClose() {
    reset();
    onClose?.();
  }

  function handleSubmit(e: Event) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    onSave?.(name.trim(), description.trim());
  }

  $effect(() => {
    if (isOpen) reset();
  });
</script>

{#if isOpen}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
    role="dialog"
    aria-modal="true"
    aria-labelledby="save-results-title"
  >
    <div
      class="w-full max-w-md rounded-lg bg-white dark:bg-gray-800 shadow-xl border border-gray-200 dark:border-gray-700"
      onclick={(e) => e.stopPropagation()}
      onkeydown={() => {}}
      role="none"
    >
      <div class="p-6">
        <h2 id="save-results-title" class="text-lg font-semibold text-gray-900 dark:text-white">
          Save analysis results
        </h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Save your current analysis for future reference.
        </p>
        <form class="mt-4 space-y-4" onsubmit={handleSubmit}>
          <div>
            <label for="results-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Name</label>
            <input
              id="results-name"
              type="text"
              required
              class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm px-3 py-2"
              placeholder="e.g. Q1 RAG analysis"
              bind:value={name}
            />
          </div>
          <div>
            <label for="results-desc" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Description (optional)</label>
            <textarea
              id="results-desc"
              rows="2"
              class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm px-3 py-2"
              placeholder="Notes about this analysis"
              bind:value={description}
            ></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600"
              onclick={handleClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={saving || !name.trim()}
            >
              {saving ? "Saving…" : "Save results"}
            </button>
          </div>
        </form>
      </div>
    </div>
    <button
      type="button"
      class="absolute inset-0 -z-10"
      aria-label="Close"
      onclick={handleClose}
    ></button>
  </div>
{/if}
