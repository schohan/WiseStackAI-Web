<script lang="ts">
  import type { ExplainableMatch, RuleEvaluation } from "../lib/stack-analyzer-types.js";

  let { match, onClose } = $props();

  let showRawTrace = $state(false);

  function allRules(m: ExplainableMatch): RuleEvaluation[] {
    return [
      ...(m.provider_evaluation?.rule_evaluations ?? []),
      ...(m.model_evaluation?.rule_evaluations ?? []),
    ];
  }

  function passedRules(m: ExplainableMatch): RuleEvaluation[] {
    return allRules(m).filter((r) => r.decision === "pass");
  }

  function failedRules(m: ExplainableMatch): RuleEvaluation[] {
    return allRules(m).filter((r) => r.decision === "fail");
  }

  function partialRules(m: ExplainableMatch): RuleEvaluation[] {
    return allRules(m).filter((r) => r.decision === "partial");
  }
</script>

{#if match}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto"
    role="dialog"
    aria-modal="true"
    aria-labelledby="why-this-model-title"
  >
    <div
      class="w-full max-w-2xl rounded-lg bg-white dark:bg-gray-800 shadow-xl border border-gray-200 dark:border-gray-700 my-8"
      onclick={(e) => e.stopPropagation()}
    >
      <div class="p-6">
        <div class="flex items-start justify-between gap-4">
          <h2 id="why-this-model-title" class="text-lg font-semibold text-gray-900 dark:text-white">
            Why this model? — {match.provider_id} / {match.model_id}
          </h2>
          <button
            type="button"
            class="rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            aria-label="Close"
            onclick={onClose}
          >
            <svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
              <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
            </svg>
          </button>
        </div>

        <!-- Summary -->
        <section class="mt-4">
          <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Summary</h3>
          <pre class="mt-2 whitespace-pre-wrap rounded-md bg-gray-50 dark:bg-gray-900 p-3 text-sm text-gray-700 dark:text-gray-300 font-sans">{match.summary}</pre>
          {#if match.final_score != null}
            <p class="mt-2 text-sm text-gray-600 dark:text-gray-400">
              Overall score: <strong>{match.final_score.toFixed(3)}</strong>
            </p>
          {/if}
        </section>

        <!-- Passed requirements -->
        <section class="mt-6">
          <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Passed requirements</h3>
          <ul class="mt-2 space-y-1">
            {#each passedRules(match) as rule (rule.rule_id + rule.message)}
              <li class="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                <span class="text-green-500 mt-0.5" aria-hidden="true">✔</span>
                <span>{rule.message}</span>
                {#if rule.expected != null || rule.actual != null}
                  <span class="text-gray-500 dark:text-gray-400">
                    (expected: {rule.expected ?? "—"}, actual: {rule.actual ?? "—"})
                  </span>
                {/if}
              </li>
            {/each}
            {#if passedRules(match).length === 0}
              <li class="text-sm text-gray-500 dark:text-gray-400">None recorded</li>
            {/if}
          </ul>
        </section>

        <!-- Tradeoffs / Rejected (if we had partial or soft rules we’d show here) -->
        {#if partialRules(match).length > 0}
          <section class="mt-6">
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Tradeoffs</h3>
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Soft preferences or partial matches</p>
            <ul class="mt-2 space-y-1">
              {#each partialRules(match) as rule (rule.rule_id + rule.message)}
                <li class="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300">
                  <span class="mt-0.5" aria-hidden="true">◐</span>
                  <span>{rule.message}</span>
                  {#if rule.weight != null}
                    <span class="text-gray-500 dark:text-gray-400">(weight: {rule.weight})</span>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        {#if failedRules(match).length > 0}
          <section class="mt-6">
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Rejected alternatives (other rules)</h3>
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Rules that would have failed for non-matching providers/models</p>
            <ul class="mt-2 space-y-1">
              {#each failedRules(match) as rule (rule.rule_id + rule.message)}
                <li class="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <span class="text-red-500 mt-0.5" aria-hidden="true">✖</span>
                  <span>{rule.message}</span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <!-- Raw evaluation trace (advanced) -->
        <section class="mt-6">
          <button
            type="button"
            class="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            onclick={() => (showRawTrace = !showRawTrace)}
          >
            {showRawTrace ? "Hide" : "Show"} raw evaluation trace
          </button>
          {#if showRawTrace}
            <div class="mt-2 rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden">
              <pre class="p-3 text-xs text-gray-700 dark:text-gray-300 overflow-x-auto bg-gray-50 dark:bg-gray-900">{JSON.stringify({ provider_evaluation: match.provider_evaluation, model_evaluation: match.model_evaluation }, null, 2)}</pre>
            </div>
          {/if}
        </section>

        <div class="mt-6 flex justify-end">
          <button
            type="button"
            class="rounded-md bg-gray-100 dark:bg-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
            onclick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
    <button
      type="button"
      class="absolute inset-0 -z-10"
      aria-label="Close"
      onclick={onClose}
    />
  </div>
{/if}
