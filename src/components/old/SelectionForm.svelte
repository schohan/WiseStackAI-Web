<script>
    let step = $state(1);
    let useCase = $state("");
    let priorities = $state({
        quality: 50,
        cost: 50,
        latency: 50,
    });
    let constraints = $state({
        budget: 500,
        privacy: "public",
        deployment: "cloud",
        hardware: "none",
    });
    let volume = $state(50000);

    let { onComplete, initialData } = $props();

    // Load initial state if provided (for refinement loop)
    $effect(() => {
        if (initialData) {
            useCase = initialData.useCase || "";
            priorities = initialData.priorities || priorities;
            constraints = initialData.constraints || constraints;
            volume = initialData.volume || volume;
        }
    });

    function nextStep() {
        if (step < 4) step += 1;
        else onComplete({ useCase, priorities, constraints, volume }); // Pass data back
    }

    function prevStep() {
        if (step > 1) step -= 1;
    }

    function selectUseCase(uc) {
        useCase = uc;
        nextStep();
    }

    const useCases = [
        {
            id: "rag",
            label: "RAG / Search",
            icon: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
            color: "blue",
        },
        {
            id: "chat",
            label: "Chatbot",
            icon: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z",
            color: "green",
        },
        {
            id: "code",
            label: "Code Gen",
            icon: "M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4",
            color: "purple",
        },
        {
            id: "vision",
            label: "Vision",
            icon: "M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z",
            color: "orange",
        },
        {
            id: "transcribe",
            label: "Transcription",
            icon: "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z",
            color: "teal",
        },
        {
            id: "custom",
            label: "Custom",
            icon: "M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4",
            color: "gray",
        },
    ];
</script>

<div
    class="bg-white dark:bg-gray-800 rounded-lg shadow-xl overflow-hidden max-w-4xl mx-auto min-h-[600px] flex flex-col"
>
    <!-- Progress Bar -->
    <div class="bg-gray-100 dark:bg-gray-700 h-2 w-full">
        <div
            class="bg-blue-600 h-full transition-all duration-300"
            style="width: {(step / 4) * 100}%"
        ></div>
    </div>

    <div class="p-8 flex-grow flex flex-col">
        <!-- Step 1: Use Case -->
        {#if step === 1}
            <div
                class="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300"
            >
                <div class="text-center">
                    <h2
                        class="text-2xl font-bold text-gray-900 dark:text-white"
                    >
                        What are you building?
                    </h2>
                    <p class="text-gray-500 dark:text-gray-400 mt-2">
                        Select your primary use case.
                    </p>
                </div>

                <div class="grid grid-cols-2 md:grid-cols-3 gap-6 mt-8">
                    {#each useCases as uc}
                        <button
                            class="flex flex-col items-center justify-center p-6 border-2 {useCase ===
                            uc.id
                                ? `border-${uc.color}-500 bg-${uc.color}-50 dark:bg-gray-700`
                                : 'border-gray-100 dark:border-gray-700'} rounded-xl hover:border-{uc.color}-500 hover:bg-{uc.color}-50 dark:hover:bg-gray-700 transition-all group"
                            onclick={() => selectUseCase(uc.id)}
                        >
                            <div
                                class="w-10 h-10 bg-{uc.color}-100 text-{uc.color}-600 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    class="h-6 w-6"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                >
                                    <path
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        stroke-width="2"
                                        d={uc.icon}
                                    />
                                </svg>
                            </div>
                            <span
                                class="font-semibold text-gray-900 dark:text-white"
                                >{uc.label}</span
                            >
                        </button>
                    {/each}
                </div>
            </div>

            <!-- Step 2: Priorities -->
        {:else if step === 2}
            <div
                class="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300"
            >
                <div class="text-center">
                    <h2
                        class="text-2xl font-bold text-gray-900 dark:text-white"
                    >
                        Define your Priorities
                    </h2>
                    <p class="text-gray-500 dark:text-gray-400 mt-2">
                        Balance Quality, Cost, and Latency.
                    </p>
                </div>

                <div class="max-w-2xl mx-auto space-y-8 w-full px-4">
                    {#each Object.entries( { quality: "Quality", cost: "Cost Analysis", latency: "Low Latency" }, ) as [key, label]}
                        <div>
                            <div class="flex justify-between mb-2">
                                <label
                                    class="text-sm font-medium text-gray-700 dark:text-gray-300 capitalize"
                                    >{label}</label
                                >
                                <span class="text-sm text-gray-500"
                                    >{priorities[key]}%</span
                                >
                            </div>
                            <input
                                type="range"
                                class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700 accent-blue-600"
                                bind:value={priorities[key]}
                            />
                        </div>
                    {/each}
                </div>
            </div>

            <!-- Step 3: Hard Constraints -->
        {:else if step === 3}
            <div
                class="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300"
            >
                <div class="text-center">
                    <h2
                        class="text-2xl font-bold text-gray-900 dark:text-white"
                    >
                        Technical Constraints
                    </h2>
                    <p class="text-gray-500 dark:text-gray-400 mt-2">
                        Filter out incompatible options.
                    </p>
                </div>

                <div class="max-w-2xl mx-auto space-y-8 w-full">
                    <!-- Budget -->
                    <div>
                        <label
                            for="budget"
                            class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
                            >Monthly Budget Limit</label
                        >
                        <div class="flex items-center gap-4">
                            <input
                                type="range"
                                id="budget"
                                min="50"
                                max="5000"
                                step="50"
                                bind:value={constraints.budget}
                                class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700 accent-green-600"
                            />
                            <span
                                class="text-lg font-bold text-gray-900 dark:text-white w-20"
                                >${constraints.budget}</span
                            >
                        </div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <!-- Privacy -->
                        <div>
                            <label
                                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
                                >Privacy / Compliance</label
                            >
                            <select
                                bind:value={constraints.privacy}
                                class="w-full p-2 border border-gray-300 rounded-md dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                            >
                                <option value="public"
                                    >Standard (Public API)</option
                                >
                                <option value="private"
                                    >Strict (HIPAA/GDPR)</option
                                >
                            </select>
                        </div>
                        <!-- Deployment -->
                        <div>
                            <label
                                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
                                >Deployment Target</label
                            >
                            <select
                                bind:value={constraints.deployment}
                                class="w-full p-2 border border-gray-300 rounded-md dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                            >
                                <option value="cloud"
                                    >Fully Managed (Cloud)</option
                                >
                                <option value="self"
                                    >Self-Hosted / On-Prem</option
                                >
                            </select>
                        </div>
                    </div>

                    <!-- Hardware -->
                    {#if constraints.deployment === "self"}
                        <div class="animate-in fade-in slide-in-from-top-2">
                            <label
                                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
                                >Available Hardware</label
                            >
                            <div class="grid grid-cols-2 gap-4">
                                {#each ["None", "Consumer GPU", "H100 Cluster"] as hw}
                                    <button
                                        class="p-2 border rounded-md text-sm {constraints.hardware ===
                                        hw.toLowerCase()
                                            ? 'bg-blue-600 text-white border-blue-600'
                                            : 'bg-gray-50 text-gray-700 border-gray-200'}"
                                        onclick={() =>
                                            (constraints.hardware =
                                                hw.toLowerCase())}
                                    >
                                        {hw}
                                    </button>
                                {/each}
                            </div>
                        </div>
                    {/if}
                </div>
            </div>

            <!-- Step 4: Volume -->
        {:else if step === 4}
            <div
                class="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300"
            >
                <div class="text-center">
                    <h2
                        class="text-2xl font-bold text-gray-900 dark:text-white"
                    >
                        Traffic Volume
                    </h2>
                    <p class="text-gray-500 dark:text-gray-400 mt-2">
                        Estimate your expected load to calculate TCO.
                    </p>
                </div>

                <div class="max-w-xl mx-auto w-full">
                    <div
                        class="bg-gray-50 dark:bg-gray-900 p-8 rounded-2xl border border-gray-100 dark:border-gray-700"
                    >
                        <label
                            for="volume"
                            class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4"
                            >Tokens per Day</label
                        >
                        <div class="relative rounded-md shadow-sm">
                            <input
                                type="number"
                                name="volume"
                                id="volume"
                                class="focus:ring-blue-500 focus:border-blue-500 block w-full pl-4 pr-12 py-4 sm:text-lg border-gray-300 rounded-md dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                                placeholder="50000"
                                bind:value={volume}
                            />
                            <div
                                class="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none"
                            >
                                <span class="text-gray-500 sm:text-sm"
                                    >tokens</span
                                >
                            </div>
                        </div>
                        <p class="mt-4 text-sm text-gray-500">
                            Roughly {Math.round(volume / 1000)}k words per day.
                        </p>
                    </div>
                </div>
            </div>
        {/if}
    </div>

    <div
        class="bg-gray-50 dark:bg-gray-700/50 p-6 flex justify-between items-center border-t border-gray-100 dark:border-gray-700"
    >
        <button
            onclick={prevStep}
            class="px-6 py-2 text-gray-600 font-medium hover:text-gray-900 disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={step === 1}
        >
            Back
        </button>

        {#if step < 4}
            <button
                onclick={nextStep}
                class="px-8 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
            >
                Next
            </button>
        {:else}
            <button
                onclick={() =>
                    onComplete({ useCase, priorities, constraints, volume })}
                class="px-8 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg transition-colors shadow-lg shadow-green-200 dark:shadow-none"
            >
                Calculate TCO & Recommend
            </button>
        {/if}
    </div>
</div>
