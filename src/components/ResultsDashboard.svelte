<script>
    let { onReset, onExport, onRefine } = $props();

    // Mock Data for visualization
    const recommendations = [
        {
            type: "Top Tier",
            model: "GPT-4o",
            provider: "OpenAI",
            cost: "$120/mo",
            reason: 'Highest reasoning score (MMLU 88.7%) matches your "Quality" priority.',
            color: "blue",
        },
        {
            type: "Balanced",
            model: "Claude 3.5 Sonnet",
            provider: "Anthropic",
            cost: "$45/mo",
            reason: "Best price/performance ratio for Code Generation.",
            color: "purple",
        },
        {
            type: "Budget",
            model: "Llama 3 8B",
            provider: "Groq",
            cost: "$5/mo",
            reason: "Meets latency requirements (<200ms) at lowest cost.",
            color: "green",
        },
    ];

    let ratings = $state({});

    function rate(model, value) {
        ratings[model] = value;
    }
</script>

<div class="space-y-12 animate-in fade-in duration-500">
    <!-- Header -->
    <div
        class="flex flex-col md:flex-row justify-between items-center bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-100 dark:border-gray-700"
    >
        <div>
            <h2 class="text-2xl font-bold text-gray-900 dark:text-white">
                Your Optimized Stack
            </h2>
            <p class="mt-1 text-gray-500 dark:text-gray-400">
                Top 3 matches based on your constraints.
            </p>
        </div>
        <div class="mt-4 md:mt-0 flex space-x-4">
            <button
                onclick={onRefine}
                class="px-4 py-2 border border-gray-300 rounded-md text-gray-700 bg-white hover:bg-gray-50 flex items-center"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    class="h-4 w-4 mr-2"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                >
                    <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                    />
                </svg>
                Refine Filters
            </button>
            <button
                onclick={onExport}
                class="px-4 py-2 bg-blue-600 rounded-md text-white hover:bg-blue-700 font-medium"
            >
                Export Report
            </button>
        </div>
    </div>

    <!-- Cards -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-7xl mx-auto">
        {#each recommendations as rec}
            <div
                class="relative bg-white dark:bg-gray-800 rounded-2xl shadow-xl border-t-8 border-{rec.color}-500 overflow-hidden hover:scale-105 transition-transform duration-300 flex flex-col"
            >
                <div class="p-8 flex-grow">
                    <div class="flex justify-between items-start">
                        <div
                            class="text-xs font-bold tracking-wide uppercase text-{rec.color}-600 mb-2"
                        >
                            {rec.type}
                        </div>
                        <!-- Feedback -->
                        <div class="flex space-x-1">
                            <button
                                onclick={() => rate(rec.model, "up")}
                                class="text-gray-400 hover:text-green-500 transition-colors {ratings[
                                    rec.model
                                ] === 'up'
                                    ? 'text-green-500'
                                    : ''}"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    class="h-5 w-5"
                                    viewBox="0 0 20 20"
                                    fill="currentColor"
                                >
                                    <path
                                        d="M2 10.5a1.5 1.5 0 113 0v6a1.5 1.5 0 01-3 0v-6zM6 10.333v5.43a2 2 0 001.106 1.79l.05.025A4 4 0 008.943 18h5.416a2 2 0 001.962-1.608l1.2-6A2 2 0 0015.56 8H12V4a2 2 0 00-2-2 1 1 0 00-1 1v.667a4 4 0 01-.8 2.4L6.8 7.933a4 4 0 00-.8 2.4z"
                                    />
                                </svg>
                            </button>
                            <button
                                onclick={() => rate(rec.model, "down")}
                                class="text-gray-400 hover:text-red-500 transition-colors {ratings[
                                    rec.model
                                ] === 'down'
                                    ? 'text-red-500'
                                    : ''}"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    class="h-5 w-5"
                                    viewBox="0 0 20 20"
                                    fill="currentColor"
                                >
                                    <path
                                        d="M18 9.5a1.5 1.5 0 11-3 0v-6a1.5 1.5 0 013 0v6zM14 9.667v-5.43a2 2 0 00-1.105-1.79l-.05-.025A4 4 0 0011.055 2H5.64a2 2 0 00-1.962 1.608l-1.2 6A2 2 0 004.44 12H8v4a2 2 0 002 2 1 1 0 001-1v-.667a4 4 0 01.8-2.4l1.4-1.866a4 4 0 00.8-2.4z"
                                    />
                                </svg>
                            </button>
                        </div>
                    </div>

                    <h3
                        class="text-2xl font-bold text-gray-900 dark:text-white"
                    >
                        {rec.model}
                    </h3>
                    <p class="text-sm text-gray-500 mb-6">via {rec.provider}</p>

                    <div class="flex items-baseline mb-6">
                        <span
                            class="text-4xl font-extrabold text-gray-900 dark:text-white"
                            >{rec.cost}</span
                        >
                        <span class="text-gray-500 ml-2">est.</span>
                    </div>

                    <div
                        class="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border-l-4 border-blue-500 mb-8"
                    >
                        <p
                            class="text-xs font-bold text-blue-800 dark:text-blue-300 uppercase mb-1"
                        >
                            Why this match?
                        </p>
                        <p class="text-gray-700 dark:text-gray-300 text-sm">
                            {rec.reason}
                        </p>
                    </div>
                </div>
                <div class="p-8 pt-0">
                    <button
                        onclick={onExport}
                        class="w-full block text-center bg-{rec.color}-600 hover:bg-{rec.color}-700 text-white font-bold py-3 px-4 rounded-lg transition-colors"
                    >
                        Select & Deploy
                    </button>
                </div>
            </div>
        {/each}
    </div>

    <!-- Comparison Table -->
    <div
        class="bg-white dark:bg-gray-800 shadow rounded-lg overflow-hidden max-w-5xl mx-auto"
    >
        <div class="px-6 py-5 border-b border-gray-200 dark:border-gray-700">
            <h3
                class="text-lg leading-6 font-medium text-gray-900 dark:text-white"
            >
                Detailed Comparison
            </h3>
        </div>
        <div class="overflow-x-auto">
            <table
                class="min-w-full divide-y divide-gray-200 dark:divide-gray-700"
            >
                <thead class="bg-gray-50 dark:bg-gray-900">
                    <tr>
                        <th
                            scope="col"
                            class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                            >Model</th
                        >
                        <th
                            scope="col"
                            class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                            >MMLU Score</th
                        >
                        <th
                            scope="col"
                            class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                            >Context Window</th
                        >
                        <th
                            scope="col"
                            class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                            >Cost / 1M Tok</th
                        >
                    </tr>
                </thead>
                <tbody
                    class="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700"
                >
                    {#each recommendations as rec}
                        <tr>
                            <td
                                class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white"
                                >{rec.model}</td
                            >
                            <td
                                class="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400"
                                >88.2</td
                            >
                            <td
                                class="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400"
                                >128k</td
                            >
                            <td
                                class="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400"
                                >{rec.cost}</td
                            >
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    </div>

    <div class="text-center pt-8 pb-12">
        <button
            onclick={onReset}
            class="text-gray-500 hover:text-gray-900 font-medium underline"
        >
            Start Over
        </button>
    </div>
</div>
