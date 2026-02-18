<script lang="ts">
  let { isOpen = false, onClose, onSave } = $props();

  let name = $state("");
  let description = $state("");
  let targetUseCase = $state("custom");

  function reset() {
    name = "";
    description = "";
    targetUseCase = "custom";
  }

  function handleClose() {
    reset();
    onClose?.();
  }

  function handleSubmit(e: Event) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave?.(name.trim(), description.trim(), targetUseCase.trim() || "custom");
    reset();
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
    aria-labelledby="save-preset-title"
  >
    <div
      class="w-full max-w-md rounded-lg bg-white dark:bg-gray-800 shadow-xl border border-gray-200 dark:border-gray-700"
      onclick={(e) => e.stopPropagation()}
    >
      <div class="p-6">
        <h2 id="save-preset-title" class="text-lg font-semibold text-gray-900 dark:text-white">
          Save as preset
        </h2>
        <form class="mt-4 space-y-4" onsubmit={handleSubmit}>
          <div>
            <label for="preset-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Name</label>
            <input
              id="preset-name"
              type="text"
              required
              class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
              placeholder="e.g. My RAG stack"
              bind:value={name}
            />
          </div>
          <div>
            <label for="preset-desc" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Description</label>
            <textarea
              id="preset-desc"
              rows="2"
              class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
              placeholder="Short description"
              bind:value={description}
            />
          </div>
          <div>
            <label for="preset-usecase" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Target use case</label>
            <input
              id="preset-usecase"
              type="text"
              class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
              placeholder="e.g. enterprise_rag"
              bind:value={targetUseCase}
            />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600"
              onclick={handleClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Save preset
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
    />
  </div>
{/if}
