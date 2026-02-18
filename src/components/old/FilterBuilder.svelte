<script lang="ts">
  import type { AIStackFilter } from "../lib/stack-analyzer-types.js";

  const CERT_OPTIONS = ["SOC2", "ISO27001", "HIPAA", "GDPR"];
  const MODALITY_OPTIONS = ["text", "image", "audio", "video", "code", "embedding"];
  const USAGE_STYLE_OPTIONS = [
    { id: "summarization", label: "Summarization" },
    { id: "reasoning", label: "Reasoning / Agents" },
    { id: "coding", label: "Coding" },
    { id: "conversation", label: "Conversation" },
    { id: "classification", label: "Classification" },
    { id: "search_rag", label: "Search / RAG" },
  ];
  const DEPLOYMENT_OPTIONS = ["public_api", "private_vpc", "on_prem", "hybrid"];
  const SDK_OPTIONS = ["python", "javascript", "java", "go", "ruby", "csharp"];

  let {
    initialFilter = {},
    onFilterChange,
    onRunAnalysis,
    analysisLoading = false,
    analysisError = null,
    compact = false,
  }: {
    initialFilter?: AIStackFilter;
    onFilterChange?: (filter: AIStackFilter) => void;
    onRunAnalysis?: () => void;
    analysisLoading?: boolean;
    analysisError?: string | null;
    compact?: boolean;
  } = $props();

  let filter = $state<AIStackFilter>(JSON.parse(JSON.stringify(initialFilter)));
  let advancedOpen = $state(false);

  $effect(() => {
    filter = JSON.parse(JSON.stringify(initialFilter));
  });

  function emit() {
    onFilterChange?.(filter);
  }

  function setReliability(
    partial: Partial<NonNullable<AIStackFilter["reliability"]>>,
  ) {
    filter.reliability = { ...filter.reliability, ...partial };
    emit();
  }

  function setSecurity(
    partial: Partial<NonNullable<AIStackFilter["security_compliance"]>>,
  ) {
    filter.security_compliance = { ...filter.security_compliance, ...partial };
    emit();
  }

  function setArchitecture(
    partial: Partial<NonNullable<AIStackFilter["architecture"]>>,
  ) {
    filter.architecture = { ...filter.architecture, ...partial };
    emit();
  }

  function setModelCapability(
    partial: Partial<NonNullable<AIStackFilter["model_capability"]>>,
  ) {
    filter.model_capability = { ...filter.model_capability, ...partial };
    emit();
  }

  function setPerformance(
    partial: Partial<NonNullable<AIStackFilter["performance"]>>,
  ) {
    filter.performance = { ...filter.performance, ...partial };
    emit();
  }

  function setCost(partial: Partial<NonNullable<AIStackFilter["cost"]>>) {
    filter.cost = { ...filter.cost, ...partial };
    emit();
  }

  function setLifecycle(
    partial: Partial<NonNullable<AIStackFilter["lifecycle"]>>,
  ) {
    filter.lifecycle = { ...filter.lifecycle, ...partial };
    emit();
  }

  function setObservability(
    partial: Partial<NonNullable<AIStackFilter["observability"]>>,
  ) {
    filter.observability = { ...filter.observability, ...partial };
    emit();
  }

  function setOptimization(
    partial: Partial<NonNullable<AIStackFilter["optimization_preferences"]>>,
  ) {
    filter.optimization_preferences = {
      ...filter.optimization_preferences,
      ...partial,
    };
    emit();
  }

  function toggleCert(cert: string) {
    const current = filter.security_compliance?.required_certifications ?? [];
    const next = current.includes(cert)
      ? current.filter((c) => c !== cert)
      : [...current, cert];
    setSecurity({ required_certifications: next });
  }

  function setModality(
    partial: Partial<NonNullable<AIStackFilter["modality"]>>,
  ) {
    filter.modality = { ...filter.modality, ...partial };
    emit();
  }

  function toggleModality(modality: string) {
    const current = filter.modality?.supported_modalities ?? [];
    const next = current.includes(modality)
      ? current.filter((m) => m !== modality)
      : [...current, modality];
    setModality({ supported_modalities: next });
  }

  function toggleUsageStyle(style: string) {
    const current = filter.model_capability?.usage_styles ?? [];
    const next = current.includes(style)
      ? current.filter((s) => s !== style)
      : [...current, style];
    setModelCapability({ usage_styles: next });
  }

  function setSafetyQuality(
    partial: Partial<NonNullable<AIStackFilter["safety_quality"]>>,
  ) {
    filter.safety_quality = { ...filter.safety_quality, ...partial };
    emit();
  }

  function setDeployment(
    partial: Partial<NonNullable<AIStackFilter["deployment"]>>,
  ) {
    filter.deployment = { ...filter.deployment, ...partial };
    emit();
  }

  function toggleDeployment(deployment: string) {
    const current = filter.deployment?.required_deployment_models ?? [];
    const next = current.includes(deployment)
      ? current.filter((d) => d !== deployment)
      : [...current, deployment];
    setDeployment({ required_deployment_models: next });
  }

  function setEcosystem(
    partial: Partial<NonNullable<AIStackFilter["ecosystem"]>>,
  ) {
    filter.ecosystem = { ...filter.ecosystem, ...partial };
    emit();
  }

  function toggleSDK(sdk: string) {
    const current = filter.ecosystem?.required_sdk_languages ?? [];
    const next = current.includes(sdk)
      ? current.filter((s) => s !== sdk)
      : [...current, sdk];
    setEcosystem({ required_sdk_languages: next });
  }

  function setCommercials(
    partial: Partial<NonNullable<AIStackFilter["commercials"]>>,
  ) {
    filter.commercials = { ...filter.commercials, ...partial };
    emit();
  }

  function run() {
    onFilterChange?.(filter);
    onRunAnalysis?.();
  }
</script>

<form
  class="space-y-6"
  onsubmit={(e) => {
    e.preventDefault();
    run();
  }}
>
  <!-- ============================================== -->
  <!-- ESSENTIAL FILTERS (always visible)            -->
  <!-- ============================================== -->
  <div class="space-y-6">
    <div class="flex items-center gap-2 mb-2">
      <div class="h-1 w-1 rounded-full bg-indigo-500"></div>
      <h3 class="text-sm font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
        Essential Filters
      </h3>
    </div>

    <!-- Cost -->
    <fieldset
      class="rounded-lg border-2 border-indigo-200 dark:border-indigo-700 bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-900/20 dark:to-gray-800/10 p-5 shadow-sm"
    >
      <legend
        class="px-3 py-1 font-semibold text-base text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-800 rounded"
        >Cost</legend
      >
      <div class="mt-2">
        <label
          for="max-cost"
          class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
        >
          Max cost per 1M tokens ($)
        </label>
        <p class="text-xs text-gray-500 dark:text-gray-400 mb-2">
          Set your budget constraint for API usage
        </p>
        <div class="relative w-48">
          <span class="absolute left-3 top-2 text-gray-500 dark:text-gray-400">$</span>
          <input
            id="max-cost"
            type="number"
            min="0"
            step="0.01"
            placeholder="e.g., 10.00"
            class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm pl-7 pr-14 py-2.5 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
            value={filter.cost?.max_cost_per_million_tokens_usd ?? ""}
            oninput={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value;
              setCost({
                max_cost_per_million_tokens_usd: v === "" ? undefined : Number(v),
              });
            }}
          />
          <span class="absolute right-3 top-2.5 text-gray-500 dark:text-gray-400 text-sm">/1M</span>
        </div>
      </div>
    </fieldset>

    <!-- Modality -->
    <fieldset
      class="rounded-lg border-2 border-indigo-200 dark:border-indigo-700 bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-900/20 dark:to-gray-800/10 p-5 shadow-sm"
    >
      <legend
        class="px-3 py-1 font-semibold text-base text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-800 rounded"
        >Modality</legend
      >
      <p class="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">
        Select the input/output types you need
      </p>
      <div class="flex flex-wrap gap-2">
        {#each MODALITY_OPTIONS as modality}
          <label
            class="inline-flex items-center gap-2 rounded-lg border-2 px-3 py-2 text-sm transition-all cursor-pointer
              {filter.modality?.supported_modalities?.includes(modality)
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                : 'border-gray-300 dark:border-gray-600 hover:border-indigo-400 dark:hover:border-indigo-500'}"
          >
            <input
              type="checkbox"
              class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
              checked={filter.modality?.supported_modalities?.includes(modality) ?? false}
              onchange={() => toggleModality(modality)}
            />
            <span class="capitalize">{modality}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <!-- Usage Style -->
    <fieldset
      class="rounded-lg border-2 border-indigo-200 dark:border-indigo-700 bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-900/20 dark:to-gray-800/10 p-5 shadow-sm"
    >
      <legend
        class="px-3 py-1 font-semibold text-base text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-800 rounded"
        >Usage Style</legend
      >
      <p class="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">
        What will you primarily use the model for?
      </p>
      <div class="flex flex-wrap gap-2">
        {#each USAGE_STYLE_OPTIONS as style}
          <label
            class="inline-flex items-center gap-2 rounded-lg border-2 px-3 py-2 text-sm transition-all cursor-pointer
              {filter.model_capability?.usage_styles?.includes(style.id)
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                : 'border-gray-300 dark:border-gray-600 hover:border-indigo-400 dark:hover:border-indigo-500'}"
          >
            <input
              type="checkbox"
              class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
              checked={filter.model_capability?.usage_styles?.includes(style.id) ?? false}
              onchange={() => toggleUsageStyle(style.id)}
            />
            <span>{style.label}</span>
          </label>
        {/each}
      </div>
    </fieldset>
  </div>

  <!-- ============================================== -->
  <!-- ADVANCED FILTERS (collapsible)                -->
  <!-- ============================================== -->
  <div class="border-t border-gray-200 dark:border-gray-700 pt-4">
    <button
      type="button"
      class="flex items-center gap-2 w-full text-left py-2 px-1 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
      onclick={() => (advancedOpen = !advancedOpen)}
    >
      <svg
        class="w-5 h-5 text-gray-500 dark:text-gray-400 transition-transform duration-200 {advancedOpen ? 'rotate-180' : ''}"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
      <span class="text-sm font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
        Advanced Filters
      </span>
      <span class="text-xs text-gray-400 dark:text-gray-500 ml-1">
        ({advancedOpen ? 'click to collapse' : 'click to expand'})
      </span>
    </button>

    {#if advancedOpen}
      <div class="mt-4 space-y-6 animate-in slide-in-from-top-2 duration-200">
        <!-- Reliability -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Reliability</legend
          >
          <div class="mt-3 space-y-4">
            <div>
              <label
                for="min-sla"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Min SLA %
              </label>
              <div class="relative w-32">
                <input
                  id="min-sla"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 pr-8 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                  value={filter.reliability?.min_sla_percent ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setReliability({
                      min_sla_percent: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="absolute right-3 top-2 text-gray-500 dark:text-gray-400">%</span>
              </div>
            </div>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.reliability?.multi_region_required ?? false}
                onchange={(e) =>
                  setReliability({
                    multi_region_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Multi-region required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.reliability?.enterprise_sla_required ?? false}
                onchange={(e) =>
                  setReliability({
                    enterprise_sla_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Enterprise SLA required</span>
            </label>
          </div>
        </fieldset>

        <!-- Security & Compliance -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Security & Compliance</legend
          >
          <div class="mt-3 space-y-4">
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.security_compliance?.zero_data_retention_required ?? false}
                onchange={(e) =>
                  setSecurity({
                    zero_data_retention_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Zero data retention required</span>
            </label>
            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Required certifications</span>
              <div class="flex flex-wrap gap-2">
                {#each CERT_OPTIONS as cert}
                  <label
                    class="inline-flex items-center gap-2 rounded-lg border-2 border-gray-300 dark:border-gray-600 px-3 py-2 text-sm hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                      checked={filter.security_compliance?.required_certifications?.includes(cert) ?? false}
                      onchange={() => toggleCert(cert)}
                    />
                    <span>{cert}</span>
                  </label>
                {/each}
              </div>
            </div>
          </div>
        </fieldset>

        <!-- Architecture -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Architecture</legend
          >
          <div class="mt-3 space-y-4">
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.architecture?.private_networking_required ?? false}
                onchange={(e) =>
                  setArchitecture({
                    private_networking_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Private networking required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.architecture?.hybrid_deployment_supported ?? false}
                onchange={(e) =>
                  setArchitecture({
                    hybrid_deployment_supported: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Hybrid deployment supported</span>
            </label>
          </div>
        </fieldset>

        <!-- Model capability -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Model Capability</legend
          >
          <div class="mt-3 space-y-4">
            <div>
              <label
                for="min-context"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Min context window (tokens)
              </label>
              <div class="relative max-w-xs">
                <input
                  id="min-context"
                  type="number"
                  min="0"
                  class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 pr-20 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                  value={filter.model_capability?.min_context_window_tokens ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setModelCapability({
                      min_context_window_tokens: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="absolute right-3 top-2 text-gray-500 dark:text-gray-400 pointer-events-none">tokens</span>
              </div>
            </div>
            <div class="flex flex-col gap-3">
              <label class="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                  checked={filter.model_capability?.reasoning_optimized ?? false}
                  onchange={(e) =>
                    setModelCapability({
                      reasoning_optimized: (e.currentTarget as HTMLInputElement).checked,
                    })}
                />
                <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Reasoning optimized</span>
              </label>
              <label class="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                  checked={filter.model_capability?.tool_calling_supported ?? false}
                  onchange={(e) =>
                    setModelCapability({
                      tool_calling_supported: (e.currentTarget as HTMLInputElement).checked,
                    })}
                />
                <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Tool calling supported</span>
              </label>
            </div>
          </div>
        </fieldset>

        <!-- Performance -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Performance</legend
          >
          <div class="mt-3 space-y-4">
            <div>
              <label
                for="max-latency"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Max P95 latency (ms)
              </label>
              <div class="relative max-w-xs">
                <input
                  id="max-latency"
                  type="number"
                  min="0"
                  class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 pr-10 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                  value={filter.performance?.max_p95_latency_ms ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setPerformance({
                      max_p95_latency_ms: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="absolute right-3 top-2 text-gray-500 dark:text-gray-400">ms</span>
              </div>
            </div>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.performance?.streaming_required ?? false}
                onchange={(e) =>
                  setPerformance({
                    streaming_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Streaming required</span>
            </label>
          </div>
        </fieldset>

        <!-- Safety & Quality -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Safety & Quality</legend
          >
          <div class="mt-3 space-y-4">
            <div>
              <label
                for="max-hallucination"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Max Hallucination Risk (1-5)
              </label>
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-2">
                Lower is better (1 = very low risk, 5 = high risk)
              </p>
              <input
                id="max-hallucination"
                type="number"
                min="1"
                max="5"
                step="1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-4 py-2.5 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.safety_quality?.max_hallucination_risk ?? ""}
                oninput={(e) => {
                  const v = (e.currentTarget as HTMLInputElement).value;
                  setSafetyQuality({
                    max_hallucination_risk: v === "" ? undefined : Number(v),
                  });
                }}
              />
            </div>
            <div>
              <label
                for="min-refusal"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Min Refusal Accuracy (1-5)
              </label>
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-2">
                Higher is better (1 = low accuracy, 5 = very high accuracy)
              </p>
              <input
                id="min-refusal"
                type="number"
                min="1"
                max="5"
                step="1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-4 py-2.5 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.safety_quality?.min_refusal_accuracy ?? ""}
                oninput={(e) => {
                  const v = (e.currentTarget as HTMLInputElement).value;
                  setSafetyQuality({
                    min_refusal_accuracy: v === "" ? undefined : Number(v),
                  });
                }}
              />
            </div>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.safety_quality?.grounding_required ?? false}
                onchange={(e) =>
                  setSafetyQuality({
                    grounding_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Grounding required</span>
            </label>
          </div>
        </fieldset>

        <!-- Deployment Models -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Deployment Models</legend
          >
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">
            Select required deployment options
          </p>
          <div class="flex flex-wrap gap-2">
            {#each DEPLOYMENT_OPTIONS as deployment}
              <label
                class="inline-flex items-center gap-2 rounded-lg border-2 border-gray-300 dark:border-gray-600 px-3 py-2 text-sm hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer"
              >
                <input
                  type="checkbox"
                  class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                  checked={filter.deployment?.required_deployment_models?.includes(deployment) ?? false}
                  onchange={() => toggleDeployment(deployment)}
                />
                <span class="capitalize">{deployment.replace(/_/g, " ")}</span>
              </label>
            {/each}
          </div>
        </fieldset>

        <!-- Ecosystem -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Ecosystem & Support</legend
          >
          <div class="mt-3 space-y-4">
            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Required SDK Languages</span>
              <div class="flex flex-wrap gap-2">
                {#each SDK_OPTIONS as sdk}
                  <label
                    class="inline-flex items-center gap-2 rounded-lg border-2 border-gray-300 dark:border-gray-600 px-3 py-2 text-sm hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                      checked={filter.ecosystem?.required_sdk_languages?.includes(sdk) ?? false}
                      onchange={() => toggleSDK(sdk)}
                    />
                    <span class="capitalize">{sdk}</span>
                  </label>
                {/each}
              </div>
            </div>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.ecosystem?.marketplace_integration_required ?? false}
                onchange={(e) =>
                  setEcosystem({
                    marketplace_integration_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Marketplace integration required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.ecosystem?.enterprise_support_required ?? false}
                onchange={(e) =>
                  setEcosystem({
                    enterprise_support_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Enterprise support required</span>
            </label>
          </div>
        </fieldset>

        <!-- Commercials -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Commercial Terms</legend
          >
          <div class="mt-3 space-y-3">
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.commercials?.enterprise_discounts_required ?? false}
                onchange={(e) =>
                  setCommercials({
                    enterprise_discounts_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Enterprise discounts required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.commercials?.committed_spend_supported ?? false}
                onchange={(e) =>
                  setCommercials({
                    committed_spend_supported: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Committed spend supported</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.commercials?.private_pricing_required ?? false}
                onchange={(e) =>
                  setCommercials({
                    private_pricing_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Private pricing required</span>
            </label>
          </div>
        </fieldset>

        <!-- Lifecycle -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Lifecycle</legend
          >
          <div class="mt-3 space-y-4">
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.lifecycle?.version_pinning_required ?? false}
                onchange={(e) =>
                  setLifecycle({
                    version_pinning_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Version pinning required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.lifecycle?.public_roadmap_required ?? false}
                onchange={(e) =>
                  setLifecycle({
                    public_roadmap_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Public roadmap required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.lifecycle?.model_governance_required ?? false}
                onchange={(e) =>
                  setLifecycle({
                    model_governance_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Model governance required</span>
            </label>
            <div>
              <label
                for="min-deprecation"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Min deprecation notice (days)
              </label>
              <div class="relative w-36">
                <input
                  id="min-deprecation"
                  type="number"
                  min="0"
                  class="block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 pr-14 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                  value={filter.lifecycle?.min_deprecation_notice_days ?? ""}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    setLifecycle({
                      min_deprecation_notice_days: v === "" ? undefined : Number(v),
                    });
                  }}
                />
                <span class="absolute right-3 top-2 text-gray-500 dark:text-gray-400">days</span>
              </div>
            </div>
          </div>
        </fieldset>

        <!-- Observability -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Observability</legend
          >
          <div class="mt-3 space-y-4">
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.observability?.audit_logs_required ?? false}
                onchange={(e) =>
                  setObservability({
                    audit_logs_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Audit logs required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.observability?.per_request_tracing_required ?? false}
                onchange={(e) =>
                  setObservability({
                    per_request_tracing_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Per-request tracing required</span>
            </label>
            <label class="flex items-center gap-2.5">
              <input
                type="checkbox"
                class="h-4 w-4 rounded text-indigo-600 dark:text-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
                checked={filter.observability?.prompt_versioning_required ?? false}
                onchange={(e) =>
                  setObservability({
                    prompt_versioning_required: (e.currentTarget as HTMLInputElement).checked,
                  })}
              />
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Prompt versioning required</span>
            </label>
          </div>
        </fieldset>

        <!-- Optimization Preferences -->
        <fieldset
          class="rounded-lg border-2 border-gray-200 dark:border-gray-700 bg-gradient-to-br from-gray-50 to-white dark:from-gray-800/30 dark:to-gray-800/10 p-5 shadow-sm hover:shadow-md transition-shadow"
        >
          <legend
            class="px-3 py-1 font-semibold text-base text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded"
            >Optimization Weights</legend
          >
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-4">
            Adjust weights (0-1) to prioritize factors. Higher = more important.
          </p>
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            <div>
              <label
                for="w-reliability"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Reliability
              </label>
              <input
                id="w-reliability"
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.optimization_preferences?.reliability_weight ?? 1}
                oninput={(e) =>
                  setOptimization({
                    reliability_weight: Number((e.currentTarget as HTMLInputElement).value),
                  })}
              />
            </div>
            <div>
              <label
                for="w-performance"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Performance
              </label>
              <input
                id="w-performance"
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.optimization_preferences?.performance_weight ?? 1}
                oninput={(e) =>
                  setOptimization({
                    performance_weight: Number((e.currentTarget as HTMLInputElement).value),
                  })}
              />
            </div>
            <div>
              <label
                for="w-cost"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Cost
              </label>
              <input
                id="w-cost"
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.optimization_preferences?.cost_weight ?? 1}
                oninput={(e) =>
                  setOptimization({
                    cost_weight: Number((e.currentTarget as HTMLInputElement).value),
                  })}
              />
            </div>
            <div>
              <label
                for="w-security"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Security
              </label>
              <input
                id="w-security"
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.optimization_preferences?.security_weight ?? 1}
                oninput={(e) =>
                  setOptimization({
                    security_weight: Number((e.currentTarget as HTMLInputElement).value),
                  })}
              />
            </div>
            <div>
              <label
                for="w-quality"
                class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Model Quality
              </label>
              <input
                id="w-quality"
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="block w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:focus:ring-indigo-400 transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500"
                value={filter.optimization_preferences?.model_quality_weight ?? 1}
                oninput={(e) =>
                  setOptimization({
                    model_quality_weight: Number((e.currentTarget as HTMLInputElement).value),
                  })}
              />
            </div>
          </div>
        </fieldset>
      </div>
    {/if}
  </div>

  <!-- Error message and submit button -->
  {#if analysisError}
    <div
      class="rounded-md bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-300"
    >
      {analysisError}
    </div>
  {/if}
  
  <div class="flex justify-end pt-4 border-t border-gray-200 dark:border-gray-700">
    <button
      type="submit"
      class="rounded-md bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      disabled={analysisLoading}
    >
      {analysisLoading ? "Running…" : "Run Analysis"}
    </button>
  </div>
</form>
