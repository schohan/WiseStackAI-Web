<script>
    import SelectionForm from "./SelectionForm.svelte";
    import ResultsDashboard from "./ResultsDashboard.svelte";
    import ExportModal from "./ExportModal.svelte";

    let view = $state("form"); // 'form' | 'results'
    let isModalOpen = $state(false);

    // Store user input state to persist between refinement loops
    let formData = $state(null);

    function handleComplete(data) {
        formData = data; // Save the data
        view = "results";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function handleRefine() {
        view = "form";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function handleReset() {
        formData = null; // Clear data
        view = "form";
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function toggleModal() {
        isModalOpen = !isModalOpen;
    }
</script>

<div class="py-12 bg-gray-50 dark:bg-gray-900 min-h-[600px]">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {#if view === "form"}
            <div class="text-center mb-12">
                <h2
                    class="text-3xl font-extrabold text-gray-900 dark:text-white"
                >
                    Find Your Best AI Model & Service
                </h2>
                <p class="mt-4 text-lg text-gray-500 dark:text-gray-400">
                    Select your use case and constraints to get started.
                </p>
            </div>
            <!-- Pass existing state if refinement -->
            <SelectionForm onComplete={handleComplete} initialData={formData} />
        {:else}
            <ResultsDashboard
                onReset={handleReset}
                onExport={toggleModal}
                onRefine={handleRefine}
            />
        {/if}
    </div>

    <ExportModal isOpen={isModalOpen} onClose={toggleModal} />
</div>
