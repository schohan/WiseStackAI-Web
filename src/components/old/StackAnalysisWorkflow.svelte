<script lang="ts">
  import {
    mockExtractIntent,
    mockDerivedMetrics,
    buildFilterFromWorkflow,
  } from "../lib/stack-analysis-mock.js";
  import type {
    DetectedIntent,
    UsageModel,
    DocumentProfile,
    DerivedMetrics,
  } from "../lib/stack-analysis-mock.js";
  import { analyze } from "../lib/stack-analyzer-api.js";
  import type { AIStackFilter, ExplainableMatch } from "../lib/stack-analyzer-types.js";
  import AnalysisResultsList from "./AnalysisResultsList.svelte";
  import WhyThisModelModal from "./WhyThisModelModal.svelte";

  type Step =
    | "entry"
    | "intent"
    | "usage"
    | "document"
    | "upload"
    | "derived"
    | "recommendations"
    | "scenario"
    | "export";

  interface ChatMessage {
    role: "system" | "user";
    text: string;
  }

  const INITIAL_SYSTEM =
    "What are you trying to build? You can describe workload scale, modalities, and constraints.";

  let messages = $state<ChatMessage[]>([{ role: "system", text: INITIAL_SYSTEM }]);
  let step = $state<Step>("entry");
  let userInput = $state("");
  let intent = $state<DetectedIntent | null>(null);
  let intentConfirmed = $state(false);
  let usage = $state<UsageModel>({
    queriesPerUserPerDay: 10,
    users: 5000,
    avgInputTokens: 3000,
    avgOutputTokens: 800,
    maxContextWindow: 128000,
  });
  let documentProfile = $state<DocumentProfile>({
    avgDocSizeMb: 6,
    pagesPerDoc: 40,
    chunkSize: 1024,
    embeddingModel: "auto",
  });
  let uploadedFiles = $state<{ name: string; detail: string }[]>([]);
  let derivedMetrics = $state<DerivedMetrics | null>(null);
  let results = $state<ExplainableMatch[]>([]);
  let analysisLoading = $state(false);
  let analysisError = $state<string | null>(null);
  let whyThisModelMatch = $state<ExplainableMatch | null>(null);
  let scenarioMultiplier = $state(1);
  let exportsReady = $state<{ pdf: boolean; csv: boolean; json: boolean; terraform: boolean }>({
    pdf: false,
    csv: false,
    json: false,
    terraform: false,
  });

  function sendUserMessage(text: string) {
    if (!text.trim()) return;
    const trimmed = text.trim();
    messages = [...messages, { role: "user", text: trimmed }];
    userInput = "";

    if (step === "entry") {
      intent = mockExtractIntent(trimmed);
      step = "intent";
      messages = [
        ...messages,
        {
          role: "system",
          text: `Detected: ${intent.summary}. Confirm or edit in the panel, then we'll collect usage numbers.`,
        },
      ];
    } else if (step === "usage") {
      messages = [
        ...messages,
        {
          role: "system",
          text: "I'll estimate a baseline workload. You can adjust the numbers in the panel anytime.",
        },
      ];
    } else if (step === "document") {
      messages = [
        ...messages,
        {
          role: "system",
          text: "If you upload real documents, I can compute exact token counts and embedding size.",
        },
      ];
    } else if (step === "scenario") {
      messages = [
        ...messages,
        {
          role: "system",
          text: `With ${scenarioMultiplier}× volume, cost and storage scale accordingly. You can export the report.`,
        },
      ];
    }
  }

  function confirmIntent() {
    intentConfirmed = true;
    step = "usage";
    messages = [
      ...messages,
      {
        role: "system",
        text: "How many queries per user per day? Rough user count and token sizes help too.",
      },
    ];
  }

  function onUsageEdit() {
    step = "usage";
  }

  function computeDerived() {
    derivedMetrics = mockDerivedMetrics(usage, documentProfile);
    step = "derived";
    messages = [
      ...messages,
      {
        role: "system",
        text: "Here are derived metrics from your inputs. Click 'Get recommendations' to see ranked stacks.",
      },
    ];
  }

  async function runAnalysis() {
    analysisError = null;
    analysisLoading = true;
    const filter: AIStackFilter = buildFilterFromWorkflow(usage, documentProfile);
    try {
      results = await analyze(filter);
      step = "recommendations";
      messages = [
        ...messages,
        {
          role: "system",
          text: "Based on your workload, here are the best-fit stacks. Option 1 prioritizes reasoning; option 2 often minimizes cost.",
        },
      ];
    } catch (e) {
      analysisError = e instanceof Error ? e.message : String(e);
    } finally {
      analysisLoading = false;
    }
  }

  function goToScenario() {
    step = "scenario";
    messages = [
      ...messages,
      { role: "system", text: "What happens if usage grows? Try 2× document volume or query fan-out." },
    ];
  }

  function applyScenario(mult: number) {
    scenarioMultiplier = mult;
  }

  function goToExport() {
    step = "export";
    messages = [
      ...messages,
      { role: "user", text: "Export this as PDF and Terraform." },
      { role: "system", text: "Done. Select formats and download from the panel." },
    ];
    exportsReady = { pdf: true, csv: false, json: false, terraform: true };
  }

  function onWhyThisModel(match: ExplainableMatch) {
    whyThisModelMatch = match;
  }

  function addMockFile() {
    uploadedFiles = [
      ...uploadedFiles,
      { name: "sample.pdf", detail: "12 pages" },
    ];
  }
</script>

<div class="flex flex-col lg:flex-row min-h-[640px]">
  <!-- Chat panel (left ~40%) -->
  <aside
    class="w-full lg:w-[40%] flex flex-col border-r border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50"
  >
    <div class="px-4 py-3 border-b border-gray-200 dark:border-gray-700">
      <h2 class="text-sm font-semibold text-gray-700 dark:text-gray-300">Chat</h2>
      <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Intent, clarification, reasoning</p>
    </div>
    <div class="flex-1 overflow-y-auto p-4 space-y-4">
      {#each messages as msg}
        <div
          class="flex gap-2 {msg.role === 'user'
            ? 'justify-end'
            : 'justify-start'}"
        >
          {#if msg.role === "system"}
            <span
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-xs font-bold"
              aria-hidden="true"
            >🧠</span
            >
          {/if}
          <div
            class="max-w-[85%] rounded-lg px-3 py-2 text-sm {msg.role === 'user'
              ? 'bg-indigo-600 text-white'
              : 'bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-200 shadow border border-gray-200 dark:border-gray-600'}"
          >
            {msg.text}
          </div>
          {#if msg.role === "user"}
            <span
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-200 dark:bg-gray-600 text-gray-600 dark:text-gray-300 text-xs font-bold"
              aria-hidden="true"
            >👤</span
            >
          {/if}
        </div>
      {/each}
    </div>
    <form
      class="p-4 border-t border-gray-200 dark:border-gray-700"
      onsubmit={(e: SubmitEvent) => {
        e.preventDefault();
        sendUserMessage(userInput);
      }}
    >
      <div class="flex gap-2">
        <input
          type="text"
          bind:value={userInput}
          placeholder="Describe your workload or answer the question…"
          class="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-500 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
        />
        <button
          type="submit"
          class="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Send
        </button>
      </div>
    </form>
  </aside>

  <!-- Context panel (right ~60%) -->
  <main class="w-full lg:w-[60%] flex flex-col overflow-hidden bg-white dark:bg-gray-800">
    <div class="px-4 py-3 border-b border-gray-200 dark:border-gray-700">
      <h2 class="text-sm font-semibold text-gray-700 dark:text-gray-300">Context</h2>
      <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Structured inputs · derived metrics · recommendations</p>
    </div>
    <div class="flex-1 overflow-y-auto p-6">
      {#if step === "entry"}
        <div class="rounded-lg border border-dashed border-gray-300 dark:border-gray-600 p-8 text-center text-gray-500 dark:text-gray-400">
          <p class="text-sm">Describe your workload in the chat to get started.</p>
          <p class="text-xs mt-2">No numbers yet — we'll collect those next.</p>
        </div>
      {:else if step === "intent" && intent}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-3">Detected Intent</h3>
          <ul class="list-disc list-inside space-y-1 text-sm text-gray-700 dark:text-gray-300">
            {#each intent.tags as tag}
              <li>{tag}</li>
            {/each}
          </ul>
          <div class="mt-4 flex gap-2">
            <button
              type="button"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
              onclick={confirmIntent}
            >
              Confirm
            </button>
          </div>
        </div>
      {:else if step === "usage" || (step === "derived" && !derivedMetrics)}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Usage Model</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Queries / user / day</span>
              <input
                type="number"
                bind:value={usage.queriesPerUserPerDay}
                min="1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Users</span>
              <input
                type="number"
                bind:value={usage.users}
                min="1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Avg input tokens/request</span>
              <input
                type="number"
                bind:value={usage.avgInputTokens}
                min="1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Avg output tokens/request</span>
              <input
                type="number"
                bind:value={usage.avgOutputTokens}
                min="1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block sm:col-span-2">
              <span class="text-xs text-gray-500 dark:text-gray-400">Max context window (tokens)</span>
              <input
                type="number"
                bind:value={usage.maxContextWindow}
                min="1000"
                step="1000"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
              onclick={computeDerived}
            >
              Compute metrics
            </button>
            <button
              type="button"
              class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200"
              onclick={() => (step = "document")}
            >
              Document profile (optional)
            </button>
          </div>
        </div>
      {:else if step === "document"}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Document Profile</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Avg doc size (MB)</span>
              <input
                type="number"
                bind:value={documentProfile.avgDocSizeMb}
                min="0"
                step="0.1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Pages / doc</span>
              <input
                type="number"
                bind:value={documentProfile.pagesPerDoc}
                min="1"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Chunk size</span>
              <input
                type="number"
                bind:value={documentProfile.chunkSize}
                min="256"
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 dark:text-gray-400">Embedding model</span>
              <input
                type="text"
                bind:value={documentProfile.embeddingModel}
                class="mt-1 block w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <button
            type="button"
            class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-500"
            onclick={() => (step = "upload")}
          >
            Next: Upload samples
          </button>
        </div>
      {:else if step === "upload"}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Upload Samples</h3>
          <div
            class="rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 p-6 text-center text-sm text-gray-500 dark:text-gray-400"
          >
            Drag & drop files · PDFs, DOCX, TXT, images, audio
          </div>
          {#if uploadedFiles.length > 0}
            <ul class="space-y-2 text-sm text-gray-700 dark:text-gray-300">
              {#each uploadedFiles as f}
                <li class="flex items-center gap-2">
                  <span class="text-green-600 dark:text-green-400">✔</span>
                  {f.name} — {f.detail}
                </li>
              {/each}
            </ul>
          {/if}
          <button
            type="button"
            class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200"
            onclick={addMockFile}
          >
            Add mock file
          </button>
          <button
            type="button"
            class="ml-2 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            onclick={computeDerived}
          >
            Compute metrics
          </button>
        </div>
      {:else if step === "derived" && derivedMetrics}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Derived Metrics</h3>
          <ul class="space-y-2 text-sm text-gray-700 dark:text-gray-300">
            <li>True tokens (OpenAI): {(derivedMetrics.tokensOpenAI / 1e6).toFixed(2)}M</li>
            <li>True tokens (Claude): {(derivedMetrics.tokensClaude / 1e6).toFixed(2)}M</li>
            <li>Chunks @{documentProfile.chunkSize}: {derivedMetrics.chunkCount.toLocaleString()}</li>
            <li>Embeddings footprint: ~{derivedMetrics.embeddingsFootprintMb} MB</li>
            <li>Est. QPM: {derivedMetrics.estimatedQpm}</li>
          </ul>
          {#if analysisError}
            <p class="text-sm text-red-600 dark:text-red-400">{analysisError}</p>
          {/if}
          <button
            type="button"
            class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            disabled={analysisLoading}
            onclick={runAnalysis}
          >
            {analysisLoading ? "Analyzing…" : "Get recommendations"}
          </button>
          <button
            type="button"
            class="ml-2 rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200"
            onclick={onUsageEdit}
          >
            Edit usage
          </button>
        </div>
      {:else if step === "recommendations"}
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Recommended stacks</h3>
            <div class="flex gap-2">
              <button
                type="button"
                class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200"
                onclick={goToScenario}
              >
                Sensitivity analysis
              </button>
              <button
                type="button"
                class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
                onclick={goToExport}
              >
                Export
              </button>
            </div>
          </div>
          <AnalysisResultsList results={results} onWhyThisModel={onWhyThisModel} />
        </div>
      {:else if step === "scenario"}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Scenario modeling</h3>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            Docs: {scenarioMultiplier}× · Cost scales roughly with volume.
          </p>
          <div class="flex gap-2">
            <button
              type="button"
              class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium"
              onclick={() => applyScenario(1)}
            >
              1×
            </button>
            <button
              type="button"
              class="rounded-md bg-gray-200 dark:bg-gray-600 px-3 py-2 text-sm font-medium"
              onclick={() => applyScenario(2)}
            >
              2×
            </button>
            <button
              type="button"
              class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white"
              onclick={goToExport}
            >
                Apply & export
              </button>
          </div>
        </div>
      {:else if step === "export"}
        <div class="rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-5 space-y-4">
          <h3 class="text-sm font-semibold text-gray-800 dark:text-gray-200">Exports ready</h3>
          <ul class="space-y-2 text-sm">
            <li class="flex items-center gap-2">
              {#if exportsReady.pdf}<span class="text-green-600">✔</span>{/if}
              PDF Architecture Summary
            </li>
            <li class="flex items-center gap-2">
              {#if exportsReady.csv}<span class="text-green-600">✔</span>{/if}
              CSV Cost Breakdown
            </li>
            <li class="flex items-center gap-2">
              {#if exportsReady.json}<span class="text-green-600">✔</span>{/if}
              JSON Workload Spec
            </li>
            <li class="flex items-center gap-2">
              {#if exportsReady.terraform}<span class="text-green-600">✔</span>{/if}
              Terraform Skeleton
            </li>
          </ul>
          <button
            type="button"
            class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            Download
          </button>
        </div>
      {:else}
        <div class="text-sm text-gray-500 dark:text-gray-400">Adjust the flow in the chat.</div>
      {/if}
    </div>
  </main>
</div>

{#if whyThisModelMatch}
  <WhyThisModelModal
    match={whyThisModelMatch}
    onClose={() => (whyThisModelMatch = null)}
  />
{/if}
