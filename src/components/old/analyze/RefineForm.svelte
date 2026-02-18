<script lang="ts">
  import { PRIORITY_OPTIONS, SCALE_OPTIONS } from "../../lib/analyze-workflows.js";
  import type { PriorityId, ScaleId } from "../../lib/analyze-workflows.js";

  let {
    priority = $bindable("balanced"),
    scale = $bindable("team"),
    onSubmit,
    onBack,
  } = $props<{
    priority?: PriorityId;
    scale?: ScaleId;
    onSubmit?: () => void;
    onBack?: () => void;
  }>();
</script>

<div class="analyze-section-header">
  <h2 class="analyze-section-title">Refine your use case</h2>
  <p class="analyze-section-subtitle">A few choices to re-rank recommendations. You can skip and keep the current ranking.</p>
</div>

<form
  class="space-y-8 max-w-2xl mx-auto"
  onsubmit={(e) => {
    e.preventDefault();
    onSubmit?.();
  }}
>
  <div>
    <label class="analyze-label mb-3 block">Priority</label>
    <div class="analyze-radio-group">
      {#each PRIORITY_OPTIONS as opt}
        <label class="analyze-radio-option {priority === opt.id ? 'analyze-radio-option--selected' : ''} flex-1 min-w-[140px]">
          <input
            type="radio"
            name="priority"
            value={opt.id}
            bind:group={priority}
            class="sr-only"
          />
          <span class="font-medium text-slate-900 dark:text-white">{opt.label}</span>
        </label>
      {/each}
    </div>
  </div>

  <div>
    <label class="analyze-label mb-3 block">Scale (rough)</label>
    <div class="analyze-radio-group">
      {#each SCALE_OPTIONS as opt}
        <label class="analyze-radio-option {scale === opt.id ? 'analyze-radio-option--selected' : ''} flex-1 min-w-[120px]">
          <input
            type="radio"
            name="scale"
            value={opt.id}
            bind:group={scale}
            class="sr-only"
          />
          <span class="font-medium text-slate-900 dark:text-white">{opt.label}</span>
        </label>
      {/each}
    </div>
  </div>

  <div class="flex flex-wrap gap-3 pt-4">
    <button type="button" class="btn-secondary" onclick={onBack}>Back</button>
    <button type="submit" class="btn-primary">Update rankings</button>
  </div>
</form>
