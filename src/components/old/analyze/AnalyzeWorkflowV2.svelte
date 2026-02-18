<script lang="ts">
  import WorkloadSelector from "./WorkloadSelector.svelte";
  import LeaderboardView from "./LeaderboardView.svelte";
  import RefineForm from "./RefineForm.svelte";
  import CompareView from "./CompareView.svelte";
  import WhyThisModelModal from "../WhyThisModelModal.svelte";
  import ExportModal from "../ExportModal.svelte";
  import { getLeaderboard } from "../../lib/analyze-workflows.js";
  import type { WorkloadId, PriorityId, ScaleId } from "../../lib/analyze-workflows.js";
  import type { ExplainableMatch } from "../../lib/stack-analyzer-types.js";

  type Step = "workload" | "leaderboard" | "refine" | "compare";

  let step = $state<Step>("workload");
  let workloadId = $state<WorkloadId | null>(null);
  let priority = $state<PriorityId>("balanced");
  let scale = $state<ScaleId>("team");
  let leaderboardItems = $state<ExplainableMatch[]>([]);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let whyThisModelMatch = $state<ExplainableMatch | null>(null);
  let exportOpen = $state(false);
  let compareSelectedIds = $state<string[]>([]);

  async function loadLeaderboard() {
    if (!workloadId) return;
    loading = true;
    error = null;
    try {
      leaderboardItems = await getLeaderboard(workloadId, { priority, scale, limit: 10 });
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to load leaderboard";
      leaderboardItems = [];
    } finally {
      loading = false;
    }
  }

  function handleWorkloadSelect(id: WorkloadId) {
    workloadId = id;
    step = "leaderboard";
    loadLeaderboard();
  }

  function handleRefine() {
    step = "refine";
  }

  function handleRefineBack() {
    step = "leaderboard";
  }

  async function handleRefineSubmit() {
    step = "leaderboard";
    await loadLeaderboard();
  }

  function handleCompare() {
    compareSelectedIds = [];
    step = "compare";
  }

  function handleCompareBack() {
    step = "leaderboard";
  }

  function handleViewDetails(match: ExplainableMatch) {
    whyThisModelMatch = match;
  }

  function closeWhyModal() {
    whyThisModelMatch = null;
  }

  function openExport() {
    exportOpen = true;
  }

  function closeExport() {
    exportOpen = false;
  }
</script>

<div>
  <!-- Progress -->
    <div class="analyze-progress-bar mb-8">
      <div
        class="analyze-progress-fill"
        style="width: {step === 'workload' ? 10 : step === 'leaderboard' ? 45 : step === 'refine' ? 65 : 90}%"
      ></div>
    </div>

    {#if error}
      <div class="mb-6 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-4 flex items-center justify-between">
        <p class="text-sm text-red-800 dark:text-red-200">{error}</p>
        <button type="button" class="btn-ghost text-sm" onclick={() => (error = null)}>Dismiss</button>
      </div>
    {/if}

    <!-- Step: Workload selection -->
    {#if step === "workload"}
      <div class="analyze-section">
        <div class="analyze-section-inner">
          <WorkloadSelector bind:selectedId={workloadId} onSelect={handleWorkloadSelect} />
        </div>
      </div>
    {/if}

    <!-- Step: Leaderboard -->
    {#if step === "leaderboard"}
      <div class="space-y-6">
        {#if workloadId}
          <div class="analyze-section">
            <div class="analyze-section-inner">
              {#if loading}
                <div class="flex items-center justify-center py-16">
                  <div class="text-slate-500 dark:text-slate-400">Loading leaderboard…</div>
                </div>
              {:else}
                <LeaderboardView
                  items={leaderboardItems}
                  workloadId={workloadId}
                  onViewDetails={handleViewDetails}
                  onRefine={handleRefine}
                  onCompare={handleCompare}
                  onExport={openExport}
                />
              {/if}
            </div>
          </div>
        {/if}
        <div class="text-center">
          <button type="button" class="btn-ghost" onclick={() => { step = "workload"; workloadId = null; leaderboardItems = []; }}>
            Choose a different workload
          </button>
        </div>
      </div>
    {/if}

    <!-- Step: Refine -->
    {#if step === "refine"}
      <div class="analyze-section">
        <div class="analyze-section-inner">
          <RefineForm
            bind:priority
            bind:scale
            onSubmit={handleRefineSubmit}
            onBack={handleRefineBack}
          />
        </div>
      </div>
    {/if}

    <!-- Step: Compare -->
    {#if step === "compare"}
      <div class="analyze-section">
        <div class="analyze-section-inner">
          <CompareView
            items={leaderboardItems}
            bind:selectedIds={compareSelectedIds}
            onBack={handleCompareBack}
            onExport={openExport}
          />
        </div>
      </div>
    {/if}
</div>

<WhyThisModelModal match={whyThisModelMatch} onClose={closeWhyModal} />
<ExportModal isOpen={exportOpen} onClose={closeExport} />
