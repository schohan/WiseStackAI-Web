<script>
    // Sample data for different scenarios
    const sampleReports = {
        fintech: {
            name: "FinTech Sentiment Analyzer",
            useCase: "RAG / Sentiment Analysis",
            priority: "Privacy & Latency",
            budget: "Medium ($500-2000/mo)",
            privacy: "Strict / On-Premise",
            latency: "<100ms",
            recommendation: {
                title: "Llama-3-70B-Instruct",
                provider: "vLLM on Private GPU",
                fitScore: 98,
                monthlyCost: 850,
                description:
                    "Based on your constraints (Privacy: Strict/On-Prem, Latency: <100ms), we recommend deploying Llama-3-70B-Instruct using vLLM on private GPU infrastructure. This configuration offers the best balance of reasoning capability and data sovereignty, outperforming cloud-based GPT-4o on your specific privacy compliance and latency metrics.",
            },
            bom: {
                modelArtifact: "meta-llama/Meta-Llama-3-70B-Instruct",
                quantization: "AWQ 4-bit",
                inferenceEngine: "vLLM v0.4.1",
                hardware: "2x NVIDIA A100 (80GB)",
            },
            deploymentParams: `model_id: "llama3-70b-awq"
tensor_parallel_size: 2
gpu_memory_utilization: 0.95
max_model_len: 8192
enforce_eager: false
trust_remote_code: true`,
            performance: [
                {
                    metric: "Latency (TTFT)",
                    target: "< 200 ms",
                    selected: "85 ms",
                    alternative: "~450 ms",
                    selectedGood: true,
                },
                {
                    metric: "Output Throughput",
                    target: "> 40 tok/s",
                    selected: "52 tok/s",
                    alternative: "~80 tok/s",
                    selectedGood: true,
                },
                {
                    metric: "Financial Reasoning (MMLU-Pro)",
                    target: "> 80.0",
                    selected: "82.3",
                    alternative: "88.7",
                    selectedGood: false,
                },
                {
                    metric: "Data Privacy Check",
                    target: "Local Only",
                    selected: "PASS (Air-gapped)",
                    alternative: "FAIL (Cloud)",
                    selectedGood: true,
                },
            ],
            risks: {
                bias: "Evaluated on BOLD dataset. Gender bias detected within acceptable thresholds (delta < 0.05). Requires system instruction wrapper.",
                licensing:
                    "Llama 3 Community License. Permissible for commercial use (<700M MAU).",
            },
        },
        healthcare: {
            name: "Healthcare Patient Support Chatbot",
            useCase: "Conversational AI / Medical Q&A",
            priority: "Privacy & Compliance",
            budget: "High ($2000-5000/mo)",
            privacy: "HIPAA Compliant",
            latency: "<200ms",
            recommendation: {
                title: "GPT-4o via Azure OpenAI",
                provider: "Azure OpenAI Service (Enterprise)",
                fitScore: 95,
                monthlyCost: 2400,
                description:
                    "Based on your constraints (Privacy: HIPAA Compliant, Latency: <200ms), we recommend GPT-4o via Azure OpenAI Service. This configuration provides enterprise-grade compliance, BAA support, and superior medical reasoning capabilities while maintaining acceptable latency for patient interactions.",
            },
            bom: {
                modelArtifact: "gpt-4o-2024-08-06",
                quantization: "N/A (Managed Service)",
                inferenceEngine: "Azure OpenAI API",
                hardware: "Managed by Azure",
            },
            deploymentParams: `deployment_name: "gpt-4o-healthcare"
api_version: "2024-08-01-preview"
max_tokens: 4096
temperature: 0.3
top_p: 0.95
presence_penalty: 0.0
frequency_penalty: 0.0`,
            performance: [
                {
                    metric: "Latency (TTFT)",
                    target: "< 200 ms",
                    selected: "145 ms",
                    alternative: "~85 ms",
                    selectedGood: true,
                },
                {
                    metric: "Output Throughput",
                    target: "> 30 tok/s",
                    selected: "65 tok/s",
                    alternative: "~52 tok/s",
                    selectedGood: true,
                },
                {
                    metric: "Medical Reasoning (MedQA)",
                    target: "> 85.0",
                    selected: "91.2",
                    alternative: "78.4",
                    selectedGood: true,
                },
                {
                    metric: "HIPAA Compliance",
                    target: "Required",
                    selected: "PASS (BAA Available)",
                    alternative: "FAIL",
                    selectedGood: true,
                },
            ],
            risks: {
                bias: "Evaluated on Fairness in Medical AI benchmark. Minimal demographic bias detected. Recommended to use with clinical oversight.",
                licensing:
                    "Azure OpenAI Enterprise Agreement. Full HIPAA compliance with Business Associate Agreement (BAA).",
            },
        },
        ecommerce: {
            name: "E-commerce Product Recommendations",
            useCase: "Embeddings / Semantic Search",
            priority: "Cost Efficiency",
            budget: "Low (<$500/mo)",
            privacy: "Standard (Cloud OK)",
            latency: "<500ms",
            recommendation: {
                title: "Claude 3.5 Haiku",
                provider: "Anthropic API",
                fitScore: 92,
                monthlyCost: 320,
                description:
                    "Based on your constraints (Budget: Low, Latency: <500ms), we recommend Claude 3.5 Haiku via Anthropic API. This model offers excellent cost-performance ratio for product recommendation tasks, with fast inference and strong semantic understanding at a fraction of the cost of larger models.",
            },
            bom: {
                modelArtifact: "claude-3-5-haiku-20241022",
                quantization: "N/A (Managed Service)",
                inferenceEngine: "Anthropic API",
                hardware: "Managed by Anthropic",
            },
            deploymentParams: `model: "claude-3-5-haiku-20241022"
max_tokens: 2048
temperature: 0.7
top_p: 0.9
top_k: 40
stream: true`,
            performance: [
                {
                    metric: "Latency (TTFT)",
                    target: "< 500 ms",
                    selected: "180 ms",
                    alternative: "~450 ms",
                    selectedGood: true,
                },
                {
                    metric: "Output Throughput",
                    target: "> 25 tok/s",
                    selected: "95 tok/s",
                    alternative: "~80 tok/s",
                    selectedGood: true,
                },
                {
                    metric: "Semantic Understanding",
                    target: "> 75.0",
                    selected: "84.1",
                    alternative: "88.7",
                    selectedGood: false,
                },
                {
                    metric: "Cost per 1M tokens",
                    target: "< $5",
                    selected: "$1.00",
                    alternative: "$15.00",
                    selectedGood: true,
                },
            ],
            risks: {
                bias: "Evaluated on commercial content generation benchmarks. No significant bias detected for product descriptions.",
                licensing:
                    "Anthropic Commercial API Terms. Standard cloud service agreement.",
            },
        },
        codegen: {
            name: "Code Generation Assistant",
            useCase: "Code Generation / Completion",
            priority: "Performance & Quality",
            budget: "Medium ($500-2000/mo)",
            privacy: "Standard (Cloud OK)",
            latency: "<300ms",
            recommendation: {
                title: "GPT-4o",
                provider: "OpenAI API",
                fitScore: 96,
                monthlyCost: 1200,
                description:
                    "Based on your constraints (Priority: Performance, Latency: <300ms), we recommend GPT-4o via OpenAI API. This model excels at code generation tasks with industry-leading HumanEval scores, strong multi-language support, and fast inference times suitable for interactive coding assistants.",
            },
            bom: {
                modelArtifact: "gpt-4o-2024-08-06",
                quantization: "N/A (Managed Service)",
                inferenceEngine: "OpenAI API",
                hardware: "Managed by OpenAI",
            },
            deploymentParams: `model: "gpt-4o-2024-08-06"
max_tokens: 8192
temperature: 0.2
top_p: 0.95
presence_penalty: 0.0
frequency_penalty: 0.0`,
            performance: [
                {
                    metric: "Latency (TTFT)",
                    target: "< 300 ms",
                    selected: "220 ms",
                    alternative: "~85 ms",
                    selectedGood: true,
                },
                {
                    metric: "Output Throughput",
                    target: "> 40 tok/s",
                    selected: "78 tok/s",
                    alternative: "~52 tok/s",
                    selectedGood: true,
                },
                {
                    metric: "Code Quality (HumanEval)",
                    target: "> 85.0",
                    selected: "92.0",
                    alternative: "82.3",
                    selectedGood: true,
                },
                {
                    metric: "Multi-Language Support",
                    target: "10+ languages",
                    selected: "PASS (20+ languages)",
                    alternative: "PASS (15+ languages)",
                    selectedGood: true,
                },
            ],
            risks: {
                bias: "Evaluated on diverse code repositories. May reflect biases in training data (e.g., Stack Overflow). Code review recommended.",
                licensing:
                    "OpenAI API Terms of Service. Standard commercial usage rights.",
            },
        },
    };

    // State management
    let selectedScenario = "fintech";
    let currentReport = sampleReports[selectedScenario];

    // Update report when scenario changes
    function selectScenario(scenario) {
        selectedScenario = scenario;
        currentReport = sampleReports[scenario];
    }
</script>

<div class="space-y-8">
    <!-- Scenario Selector -->
    <div
        class="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-900 p-6 rounded-lg border border-blue-200 dark:border-gray-700"
    >
        <h2 class="text-xl font-bold text-gray-900 dark:text-white mb-4">
            Select a Sample Scenario
        </h2>
        <p class="text-sm text-gray-600 dark:text-gray-400 mb-4">
            Choose from different use cases to see how AI Stack Pilot analyzes
            and recommends the best AI service and model for your needs.
        </p>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
                on:click={() => selectScenario("fintech")}
                class="p-4 rounded-lg border-2 transition-all text-left {selectedScenario ===
                'fintech'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/30 shadow-lg'
                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-blue-400'}"
            >
                <div
                    class="text-lg font-semibold text-gray-900 dark:text-white mb-1"
                >
                    FinTech
                </div>
                <div class="text-sm text-gray-600 dark:text-gray-400">
                    Sentiment Analysis
                </div>
                <div class="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Privacy: Strict • Latency: &lt;100ms
                </div>
            </button>

            <button
                on:click={() => selectScenario("healthcare")}
                class="p-4 rounded-lg border-2 transition-all text-left {selectedScenario ===
                'healthcare'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/30 shadow-lg'
                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-blue-400'}"
            >
                <div
                    class="text-lg font-semibold text-gray-900 dark:text-white mb-1"
                >
                    Healthcare
                </div>
                <div class="text-sm text-gray-600 dark:text-gray-400">
                    Patient Support
                </div>
                <div class="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Privacy: HIPAA • Latency: &lt;200ms
                </div>
            </button>

            <button
                on:click={() => selectScenario("ecommerce")}
                class="p-4 rounded-lg border-2 transition-all text-left {selectedScenario ===
                'ecommerce'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/30 shadow-lg'
                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-blue-400'}"
            >
                <div
                    class="text-lg font-semibold text-gray-900 dark:text-white mb-1"
                >
                    E-commerce
                </div>
                <div class="text-sm text-gray-600 dark:text-gray-400">
                    Product Recommendations
                </div>
                <div class="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Budget: Low • Latency: &lt;500ms
                </div>
            </button>

            <button
                on:click={() => selectScenario("codegen")}
                class="p-4 rounded-lg border-2 transition-all text-left {selectedScenario ===
                'codegen'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/30 shadow-lg'
                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-blue-400'}"
            >
                <div
                    class="text-lg font-semibold text-gray-900 dark:text-white mb-1"
                >
                    Code Generation
                </div>
                <div class="text-sm text-gray-600 dark:text-gray-400">
                    Development Assistant
                </div>
                <div class="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Priority: Performance • Latency: &lt;300ms
                </div>
            </button>
        </div>
    </div>

    <!-- Report Display -->
    <div class="bg-white dark:bg-gray-800 shadow-xl rounded-lg overflow-hidden">
        <!-- Header -->
        <div
            class="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-8 text-white"
        >
            <h1 class="text-3xl font-bold mb-2">
                AI Service Specification Report
            </h1>
            <p class="text-blue-100">
                Project: <span class="font-semibold">{currentReport.name}</span>
            </p>
            <div class="mt-4 flex flex-wrap gap-3 text-sm">
                <span class="bg-white/20 px-3 py-1 rounded-full">
                    Use Case: {currentReport.useCase}
                </span>
                <span class="bg-white/20 px-3 py-1 rounded-full">
                    Priority: {currentReport.priority}
                </span>
                <span class="bg-white/20 px-3 py-1 rounded-full">
                    Budget: {currentReport.budget}
                </span>
            </div>
        </div>

        <!-- Content -->
        <div class="px-6 py-8 space-y-8">
            <!-- Executive Summary -->
            <section>
                <h4
                    class="text-lg font-semibold text-gray-900 dark:text-white mb-3"
                >
                    1. Executive Recommendation
                </h4>
                <div
                    class="bg-blue-50 dark:bg-blue-900/20 p-5 rounded-lg border-l-4 border-blue-500"
                >
                    <p class="text-gray-700 dark:text-gray-300 leading-relaxed">
                        {currentReport.recommendation.description}
                    </p>
                    <div class="mt-4 flex flex-wrap items-center gap-3">
                        <span
                            class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800 dark:bg-green-800/20 dark:text-green-300"
                        >
                            Fit Score: {currentReport.recommendation
                                .fitScore}/100
                        </span>
                        <span
                            class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800 dark:bg-blue-800/20 dark:text-blue-300"
                        >
                            Est. Monthly TCO: ${currentReport.recommendation
                                .monthlyCost}
                        </span>
                    </div>
                </div>
            </section>

            <!-- Deployment Specs & BOM -->
            <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                    <h4
                        class="text-lg font-bold text-gray-900 dark:text-white mb-3"
                    >
                        2. Bill of Materials (BOM)
                    </h4>
                    <ul
                        class="divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg"
                    >
                        <li class="p-4 flex justify-between text-sm">
                            <span class="text-gray-500 dark:text-gray-400"
                                >Model Artifact</span
                            >
                            <span
                                class="font-mono text-gray-900 dark:text-white text-xs"
                            >
                                {currentReport.bom.modelArtifact}
                            </span>
                        </li>
                        <li class="p-4 flex justify-between text-sm">
                            <span class="text-gray-500 dark:text-gray-400"
                                >Quantization</span
                            >
                            <span
                                class="font-mono text-gray-900 dark:text-white"
                            >
                                {currentReport.bom.quantization}
                            </span>
                        </li>
                        <li class="p-4 flex justify-between text-sm">
                            <span class="text-gray-500 dark:text-gray-400"
                                >Inference Engine</span
                            >
                            <span
                                class="font-mono text-gray-900 dark:text-white"
                            >
                                {currentReport.bom.inferenceEngine}
                            </span>
                        </li>
                        <li class="p-4 flex justify-between text-sm">
                            <span class="text-gray-500 dark:text-gray-400"
                                >Recommended Hardware</span
                            >
                            <span
                                class="font-mono text-gray-900 dark:text-white"
                            >
                                {currentReport.bom.hardware}
                            </span>
                        </li>
                    </ul>
                </div>
                <div>
                    <h4
                        class="text-lg font-bold text-gray-900 dark:text-white mb-3"
                    >
                        3. Deployment Parameters
                    </h4>
                    <div class="bg-gray-900 rounded-lg p-4 overflow-x-auto">
                        <pre
                            class="text-green-400 text-sm font-mono">{currentReport.deploymentParams}</pre>
                    </div>
                </div>
            </section>

            <!-- Performance Matrix -->
            <section>
                <h4
                    class="text-lg font-bold text-gray-900 dark:text-white mb-3"
                >
                    4. Performance Validation Matrix
                </h4>
                <div class="overflow-x-auto">
                    <table
                        class="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg"
                    >
                        <thead class="bg-gray-50 dark:bg-gray-900">
                            <tr>
                                <th
                                    scope="col"
                                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                                >
                                    Metric
                                </th>
                                <th
                                    scope="col"
                                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                                >
                                    Target
                                </th>
                                <th
                                    scope="col"
                                    class="px-6 py-3 text-left text-xs font-medium text-blue-600 dark:text-blue-400 uppercase tracking-wider"
                                >
                                    Selected ({currentReport.recommendation
                                        .title})
                                </th>
                                <th
                                    scope="col"
                                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                                >
                                    Alternative
                                </th>
                            </tr>
                        </thead>
                        <tbody
                            class="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700 text-sm"
                        >
                            {#each currentReport.performance as perf}
                                <tr>
                                    <td
                                        class="px-6 py-4 whitespace-nowrap font-medium text-gray-900 dark:text-white"
                                    >
                                        {perf.metric}
                                    </td>
                                    <td
                                        class="px-6 py-4 whitespace-nowrap text-gray-500 dark:text-gray-400"
                                    >
                                        {perf.target}
                                    </td>
                                    <td
                                        class="px-6 py-4 whitespace-nowrap {perf.selectedGood
                                            ? 'text-green-600 font-bold'
                                            : 'text-gray-900 dark:text-white'}"
                                    >
                                        {perf.selected}
                                    </td>
                                    <td
                                        class="px-6 py-4 whitespace-nowrap text-gray-500 dark:text-gray-400"
                                    >
                                        {perf.alternative}
                                    </td>
                                </tr>
                            {/each}
                        </tbody>
                    </table>
                </div>
            </section>

            <!-- Risk & Compliance -->
            <section>
                <h4
                    class="text-lg font-bold text-gray-900 dark:text-white mb-3"
                >
                    5. Risk & Compliance Audit
                </h4>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="bg-gray-50 dark:bg-gray-900 p-4 rounded-lg">
                        <span
                            class="block font-semibold text-gray-900 dark:text-white mb-2"
                        >
                            Bias Assessment
                        </span>
                        <p
                            class="text-sm text-gray-600 dark:text-gray-400 leading-relaxed"
                        >
                            {currentReport.risks.bias}
                        </p>
                    </div>
                    <div class="bg-gray-50 dark:bg-gray-900 p-4 rounded-lg">
                        <span
                            class="block font-semibold text-gray-900 dark:text-white mb-2"
                        >
                            Licensing
                        </span>
                        <p
                            class="text-sm text-gray-600 dark:text-gray-400 leading-relaxed"
                        >
                            {currentReport.risks.licensing}
                        </p>
                    </div>
                </div>
            </section>
        </div>

        <!-- Footer Actions -->
        <div
            class="bg-gray-50 dark:bg-gray-900 px-6 py-4 border-t border-gray-200 dark:border-gray-700 flex flex-wrap justify-end gap-3"
        >
            <button
                class="px-5 py-2 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
                Download JSON BOM
            </button>
            <button
                class="px-5 py-2 bg-green-600 text-white rounded-lg shadow-sm text-sm font-medium hover:bg-green-700 transition-colors"
            >
                Export Full PDF
            </button>
            <a
                href="/analyze"
                class="px-5 py-2 bg-blue-600 text-white rounded-lg shadow-sm text-sm font-medium hover:bg-blue-700 transition-colors"
            >
                Start Your Own Analysis →
            </a>
        </div>
    </div>
</div>
