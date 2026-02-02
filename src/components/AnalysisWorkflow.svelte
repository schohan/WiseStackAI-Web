<script>
    import SelectionForm from "./SelectionForm.svelte";
    import ResultsDashboard from "./ResultsDashboard.svelte";
    import ExportModal from "./ExportModal.svelte";

    export let configurationName = ""; // Bound from parent

    let view = "form"; // 'form' | 'results'
    let isModalOpen = false;
    let formData = null;

    function handleComplete(data) {
        if (!configurationName.trim()) {
            alert("Please enter a Configuration Name before proceeding.");
            return;
        }
        formData = data;
        // Simulate "Saving" and "Submitting Job"
        console.log(`Saving configuration '${configurationName}'`, formData);

        view = "results";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function handleRefine() {
        view = "form";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function handleReset() {
        formData = null;
        view = "form";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function toggleModal() {
        isModalOpen = !isModalOpen;
    }
</script>

<div
    class="bg-gray-50 dark:bg-gray-900 min-h-[600px] p-6 rounded-lg border border-gray-200 dark:border-gray-700"
>
    {#if view === "form"}
        <!-- Pass existing state if refinement -->
        <SelectionForm onComplete={handleComplete} initialData={formData} />
    {:else}
        <div
            class="mb-6 p-4 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-md flex items-start"
        >
            <div class="flex-shrink-0">
                <svg
                    class="h-5 w-5 text-green-400"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                >
                    <path
                        fill-rule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                        clip-rule="evenodd"
                    />
                </svg>
            </div>
            <div class="ml-3">
                <h3
                    class="text-sm font-medium text-green-800 dark:text-green-300"
                >
                    Analysis Complete
                </h3>
                <div class="mt-2 text-sm text-green-700 dark:text-green-400">
                    <p>
                        Report generated for configuration: <strong
                            >{configurationName}</strong
                        >
                    </p>
                </div>
            </div>
        </div>
        <ResultsDashboard
            onReset={handleReset}
            onExport={toggleModal}
            onRefine={handleRefine}
        />
    {/if}

    <ExportModal isOpen={isModalOpen} onClose={toggleModal} />
</div>
