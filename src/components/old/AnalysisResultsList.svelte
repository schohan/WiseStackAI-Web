<script lang="ts">
  import ModelView from "./analyze/ModelView.svelte";
  import type { ExplainableMatch } from "../lib/stack-analyzer-types.js";

  let { results = [], onWhyThisModel } = $props<{
    results?: ExplainableMatch[];
    onWhyThisModel?: (match: ExplainableMatch) => void;
  }>();
</script>

<ModelView
  items={results}
  viewFormat="table"
  showRank={true}
  onViewDetails={onWhyThisModel}
/>
