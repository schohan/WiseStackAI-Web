<script lang="ts">
  import ModelView from "./ModelView.svelte";
  import type { ExplainableMatch } from "../../lib/stack-analyzer-types.js";
  import { WORKLOAD_TYPES } from "../../lib/analyze-workflows.js";
  import type { WorkloadId } from "../../lib/analyze-workflows.js";

  let {
    items = [],
    workloadId,
    onViewDetails,
    onRefine,
    onCompare,
    onExport,
  } = $props<{
    items: ExplainableMatch[];
    workloadId: WorkloadId;
    onViewDetails?: (match: ExplainableMatch) => void;
    onRefine?: () => void;
    onCompare?: () => void;
    onExport?: () => void;
  }>();

  const workloadLabel = $derived(WORKLOAD_TYPES.find((w) => w.id === workloadId)?.label ?? workloadId);
</script>

<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
  <div>
    <h2 class="analyze-section-title">Best models for {workloadLabel}</h2>
    <p class="analyze-section-subtitle">Ranked by fit for your workload. Refine with priority and scale for better results.</p>
  </div>
  <div class="flex flex-wrap gap-2">
    <button type="button" class="btn-secondary" onclick={onRefine}>Refine my use case</button>
    <button type="button" class="btn-primary" onclick={onCompare} disabled={items.length === 0}>Compare models</button>
    <button type="button" class="btn-ghost" onclick={onExport}>Export</button>
  </div>
</div>

<ModelView
  items={items}
  viewFormat="table"
  showRank={true}
  onViewDetails={onViewDetails}
/>
