<script lang="ts">
  import type { AIStackFilter } from "../lib/stack-analyzer-types.js";

  const CERT_OPTIONS = ["SOC2", "ISO27001", "HIPAA", "GDPR"];

  let {
    initialFilter = {},
    onFilterChange,
    onRunAnalysis,
    analysisLoading = false,
    analysisError = null,
  } = $props();

  let filter = $state<AIStackFilter>(JSON.parse(JSON.stringify(initialFilter)));

  $effect(() => {
    filter = JSON.parse(JSON.stringify(initialFilter));
  });

  function emit() {
    onFilterChange?.(filter);
  }

  function setReliability(partial: Partial<NonNullable<AIStackFilter["reliability"]>>) {
    filter.reliability = { ...filter.reliability, ...partial };
    emit();
  }

  function setSecurity(partial: Partial<NonNullable<AIStackFilter["security_compliance"]>>) {
    filter.security_compliance = { ...filter.security_compliance, ...partial };
    emit();
  }

  function setArchitecture(partial: Partial<NonNullable<AIStackFilter["architecture"]>>) {
    filter.architecture = { ...filter.architecture, ...partial };
    emit();
  }

  function setModelCapability(partial: Partial<NonNullable<AIStackFilter["model_capability"]>>) {
    filter.model_capability = { ...filter.model_capability, ...partial };
    emit();
  }

  function setPerformance(partial: Partial<NonNullable<AIStackFilter["performance"]>>) {
    filter.performance = { ...filter.performance, ...partial };
    emit();
  }

  function setCost(partial: Partial<NonNullable<AIStackFilter["cost"]>>) {
    filter.cost = { ...filter.cost, ...partial };
    emit();
  }

  function setLifecycle(partial: Partial<NonNullable<AIStackFilter["lifecycle"]>>) {
    filter.lifecycle = { ...filter.lifecycle, ...partial };
    emit();
  }

  function setObservability(partial: Partial<NonNullable<AIStackFilter["observability"]>>) {
    filter.observability = { ...filter.observability, ...partial };
    emit();
  }

  function setOptimization(partial: Partial<NonNullable<AIStackFilter["optimization_preferences"]>>) {
    filter.optimization_preferences = { ...filter.optimization_preferences, ...partial };
    emit();
  }

  function toggleCert(cert: string) {
    const current = filter.security_compliance?.required_certifications ?? [];
    const next = current.includes(cert) ? current.filter((c) => c !== cert) : [...current, cert];
    setSecurity({ required_certifications: next });
  }

  function run() {
    onFilterChange?.(filter);
    onRunAnalysis?.();
  }
</script>

<form class="space-y-8" onsubmit={(e) => { e.preventDefault(); run(); }}>
  <!-- Reliability -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Reliability & SLA</legend>
    <div class="mt-3 space-y-3">
      <div>
        <label for="min-sla" class="block text-sm text-gray-600 dark:text-gray-400">
          Min SLA % (Production reliability)
        </label>
        <input
          id="min-sla"
          type="number"
          min="0"
          max="100"
          step="0.1"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.reliability?.min_sla_percent ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setReliability({ min_sla_percent: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.reliability?.multi_region_required ?? false}
          onchange={(e) => setReliability({ multi_region_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Multi-region required</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.reliability?.enterprise_sla_required ?? false}
          onchange={(e) => setReliability({ enterprise_sla_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Enterprise SLA required</span>
      </label>
    </div>
  </fieldset>

  <!-- Security & Compliance -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Security & Compliance</legend>
    <div class="mt-3 space-y-3">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.security_compliance?.zero_data_retention_required ?? false}
          onchange={(e) => setSecurity({ zero_data_retention_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Zero data retention required</span>
      </label>
      <div>
        <span class="block text-sm text-gray-600 dark:text-gray-400 mb-2">Required certifications</span>
        <div class="flex flex-wrap gap-2">
          {#each CERT_OPTIONS as cert}
            <label class="inline-flex items-center gap-1 rounded border border-gray-300 dark:border-gray-600 px-2 py-1 text-sm">
              <input
                type="checkbox"
                class="rounded"
                checked={filter.security_compliance?.required_certifications?.includes(cert) ?? false}
                onchange={() => toggleCert(cert)}
              />
              {cert}
            </label>
          {/each}
        </div>
      </div>
    </div>
  </fieldset>

  <!-- Architecture -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Architecture</legend>
    <div class="mt-3 space-y-2">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.architecture?.private_networking_required ?? false}
          onchange={(e) => setArchitecture({ private_networking_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Private networking required</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.architecture?.hybrid_deployment_supported ?? false}
          onchange={(e) => setArchitecture({ hybrid_deployment_supported: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Hybrid deployment supported</span>
      </label>
    </div>
  </fieldset>

  <!-- Model capability -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Model capability</legend>
    <div class="mt-3 space-y-3">
      <div>
        <label for="min-context" class="block text-sm text-gray-600 dark:text-gray-400">Min context window (tokens)</label>
        <input
          id="min-context"
          type="number"
          min="0"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.model_capability?.min_context_window_tokens ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setModelCapability({ min_context_window_tokens: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.model_capability?.reasoning_optimized ?? false}
          onchange={(e) => setModelCapability({ reasoning_optimized: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Reasoning optimized</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.model_capability?.tool_calling_supported ?? false}
          onchange={(e) => setModelCapability({ tool_calling_supported: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Tool calling supported</span>
      </label>
    </div>
  </fieldset>

  <!-- Performance -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Performance</legend>
    <div class="mt-3 space-y-3">
      <div>
        <label for="max-p95" class="block text-sm text-gray-600 dark:text-gray-400">Max p95 latency (ms)</label>
        <input
          id="max-p95"
          type="number"
          min="0"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.performance?.max_p95_latency_ms ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setPerformance({ max_p95_latency_ms: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.performance?.streaming_required ?? false}
          onchange={(e) => setPerformance({ streaming_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Streaming required</span>
      </label>
    </div>
  </fieldset>

  <!-- Cost -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Cost</legend>
    <div class="mt-3">
      <label for="max-cost" class="block text-sm text-gray-600 dark:text-gray-400">
        Max cost per million output tokens (USD)
      </label>
      <input
        id="max-cost"
        type="number"
        min="0"
        step="0.01"
        class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
        value={filter.cost?.max_cost_per_million_tokens_usd ?? ""}
        oninput={(e) => {
          const v = (e.currentTarget as HTMLInputElement).value;
          setCost({ max_cost_per_million_tokens_usd: v === "" ? undefined : Number(v) });
        }}
      />
    </div>
  </fieldset>

  <!-- Lifecycle -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Lifecycle</legend>
    <div class="mt-3 space-y-3">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.lifecycle?.version_pinning_required ?? false}
          onchange={(e) => setLifecycle({ version_pinning_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Version pinning required</span>
      </label>
      <div>
        <label for="min-deprecation" class="block text-sm text-gray-600 dark:text-gray-400">Min deprecation notice (days)</label>
        <input
          id="min-deprecation"
          type="number"
          min="0"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.lifecycle?.min_deprecation_notice_days ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setLifecycle({ min_deprecation_notice_days: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
    </div>
  </fieldset>

  <!-- Observability -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Observability</legend>
    <div class="mt-3 space-y-2">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.observability?.audit_logs_required ?? false}
          onchange={(e) => setObservability({ audit_logs_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Audit logs required</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          class="rounded border-gray-300 dark:border-gray-600"
          checked={filter.observability?.per_request_tracing_required ?? false}
          onchange={(e) => setObservability({ per_request_tracing_required: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span class="text-sm text-gray-700 dark:text-gray-300">Per-request tracing required</span>
      </label>
    </div>
  </fieldset>

  <!-- Optimization weights (soft preferences) -->
  <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
    <legend class="text-sm font-semibold text-gray-900 dark:text-white">Optimization weights (0–1)</legend>
    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Latency sensitivity and tradeoffs</p>
    <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label for="w-rel" class="block text-sm text-gray-600 dark:text-gray-400">Reliability</label>
        <input
          id="w-rel"
          type="number"
          min="0"
          max="1"
          step="0.05"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.optimization_preferences?.reliability_weight ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setOptimization({ reliability_weight: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <div>
        <label for="w-perf" class="block text-sm text-gray-600 dark:text-gray-400">Performance</label>
        <input
          id="w-perf"
          type="number"
          min="0"
          max="1"
          step="0.05"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.optimization_preferences?.performance_weight ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setOptimization({ performance_weight: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <div>
        <label for="w-cost" class="block text-sm text-gray-600 dark:text-gray-400">Cost</label>
        <input
          id="w-cost"
          type="number"
          min="0"
          max="1"
          step="0.05"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.optimization_preferences?.cost_weight ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setOptimization({ cost_weight: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
      <div>
        <label for="w-sec" class="block text-sm text-gray-600 dark:text-gray-400">Security</label>
        <input
          id="w-sec"
          type="number"
          min="0"
          max="1"
          step="0.05"
          class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm sm:text-sm"
          value={filter.optimization_preferences?.security_weight ?? ""}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setOptimization({ security_weight: v === "" ? undefined : Number(v) });
          }}
        />
      </div>
    </div>
  </fieldset>

  {#if analysisError}
    <div class="rounded-md bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-300">
      {analysisError}
    </div>
  {/if}
  <div class="flex justify-end">
    <button
      type="submit"
      class="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
      disabled={analysisLoading}
    >
      {analysisLoading ? "Running…" : "Run analysis"}
    </button>
  </div>
</form>
