<script lang="ts">
  const steps = [
    {
      title: "Browse the Model Registry",
      description: "Compare catalog entries by provider, capabilities, context window, and token pricing.",
      details: ["Filter by task and capability", "Review model details and provider metadata", "Save models to a collection"],
    },
    {
      title: "Build a Workspace Shortlist",
      description: "Group candidates, prompts, datasets, and evaluation decisions around one use case.",
      details: ["Add candidate models", "Save reusable prompts", "Organize related work in one workspace"],
    },
    {
      title: "Compare Prompt Responses",
      description: "When Model Matcher is enabled, send the same prompt to selected models and record a winner.",
      details: ["Choose a scoring category or selected models", "Compare responses and judgments", "Save the winner to the workspace shortlist"],
    },
    {
      title: "Run a Dataset Evaluation",
      description: "When evaluations are enabled, select a versioned dataset, candidate models, and metrics.",
      details: ["Import examples, use a sample dataset, or review a generated draft", "Estimate credits before running", "Review quality, latency, and cost"],
    },
    {
      title: "Record a Model Decision",
      description: "Review the results, choose a model, and record why you chose it in the evaluation.",
      details: ["Review model results and individual cases", "Export results as CSV or JSON", "See selection history in the workspace"],
    },
    {
      title: "Watch for Model Drift",
      description: "When drift monitoring is enabled, track a selected model and its baseline evaluation.",
      details: ["Review registry change alerts", "Configure scheduled checks on a baseline dataset", "Start a re-evaluation from an alert"],
    },
  ];

  let active = $state(0);
</script>

<div class="grid lg:grid-cols-5 gap-8 lg:gap-10 items-start">
  <div class="lg:col-span-2 flex flex-col gap-2">
    {#each steps as step, i}
      {@const isActive = active === i}
      <button
        type="button"
        aria-pressed={isActive}
        aria-controls="workflow-step"
        class="rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors {isActive
          ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-950 dark:text-brand-300'
          : 'border-slate-200 bg-white text-slate-800 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-slate-200'}"
        onclick={() => (active = i)}
      >
        {step.title}
      </button>
    {/each}
  </div>

  <div id="workflow-step" class="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-gray-700 dark:bg-gray-900" aria-live="polite">
    <h3 class="text-xl font-semibold text-slate-900 dark:text-white">{steps[active].title}</h3>
    <p class="mt-3 text-slate-600 dark:text-slate-400">{steps[active].description}</p>
    <ul class="mt-5 list-disc space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-300">
      {#each steps[active].details as detail}
        <li>{detail}</li>
      {/each}
    </ul>
  </div>
</div>
