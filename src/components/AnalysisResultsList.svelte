<script lang="ts">
  import type { ExplainableMatch } from "../lib/stack-analyzer-types.js";

  let { results = [], onWhyThisModel } = $props();
</script>

<div class="space-y-4">
  {#if results.length === 0}
    <p class="text-gray-500 dark:text-gray-400">No matches. Try loosening your filters.</p>
  {:else}
    <div class="overflow-x-auto">
      <table class="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
        <thead class="bg-gray-50 dark:bg-gray-800">
          <tr>
            <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Provider
            </th>
            <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Model
            </th>
            <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Score
            </th>
            <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Badges
            </th>
            <th scope="col" class="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Action
            </th>
          </tr>
        </thead>
        <tbody class="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
          {#each results as match (match.provider_id + match.model_id)}
            <tr class="hover:bg-gray-50 dark:hover:bg-gray-700/50">
              <td class="px-4 py-3 text-sm font-medium text-gray-900 dark:text-white">
                {match.provider_id}
              </td>
              <td class="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                {match.model_id}
              </td>
              <td class="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                {match.final_score != null ? match.final_score.toFixed(3) : "—"}
              </td>
              <td class="px-4 py-3">
                <div class="flex flex-wrap gap-1">
                  {#if match.provider_evaluation?.rule_evaluations?.some((r) => r.category === "reliability" && r.decision === "pass")}
                    <span class="inline-flex items-center rounded-full bg-green-100 dark:bg-green-900/40 px-2 py-0.5 text-xs font-medium text-green-800 dark:text-green-300">
                      Meets SLA
                    </span>
                  {/if}
                  {#if match.provider_evaluation?.rule_evaluations?.some((r) => r.category === "security_compliance" && r.decision === "pass")}
                    <span class="inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 text-xs font-medium text-blue-800 dark:text-blue-300">
                      Zero data retention
                    </span>
                  {/if}
                  {#if match.model_evaluation?.rule_evaluations?.some((r) => r.rule_id === "reasoning" && r.decision === "pass")}
                    <span class="inline-flex items-center rounded-full bg-purple-100 dark:bg-purple-900/40 px-2 py-0.5 text-xs font-medium text-purple-800 dark:text-purple-300">
                      Agent-ready
                    </span>
                  {/if}
                </div>
              </td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                  onclick={() => onWhyThisModel?.(match)}
                >
                  Why this model?
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
