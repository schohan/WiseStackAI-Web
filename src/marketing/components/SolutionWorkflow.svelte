<script lang="ts">
  interface Step {
    number: string;
    title: string;
    description: string;
  }

  const steps: Step[] = [
    {
      number: "1",
      title: "Browse Registry",
      description:
        "Explore 100+ models with live pricing, capabilities, benchmarks, and compliance metadata — continuously refreshed.",
    },
    {
      number: "2",
      title: "Create Preset",
      description:
        "Define your requirements once — task type, budget, latency, compliance, and context-window needs.",
    },
    {
      number: "3",
      title: "Upload Golden Dataset",
      description:
        "Evaluate against your production workload — real documents, real prompts, real expected outputs.",
    },
    {
      number: "4",
      title: "Run Evaluation",
      description:
        "Multi-dimensional scoring across performance, cost, compliance, and latency in a single run.",
    },
    {
      number: "5",
      title: "Get Recommendation",
      description:
        "Three-tier results — Performance, Budget, and Balanced — with full audit trail for every decision.",
    },
    {
      number: "6",
      title: "Monitor Drift",
      description:
        "Continuous monitoring for pricing changes, capability updates, and deprecations — with proactive alerts.",
    },
  ];

  let active = $state(0);

  function slugify(title: string) {
    return title.toLowerCase().replace(/\s+/g, "-");
  }
</script>

<div class="grid lg:grid-cols-5 gap-8 lg:gap-10 items-start">
  <!-- Left: step selector -->
  <div class="lg:col-span-2 flex flex-col gap-2">
    {#each steps as step, i}
      {@const isActive = active === i}
      <button
        type="button"
        class="step-card {isActive ? 'step-card--active' : ''}"
        onclick={() => (active = i)}
      >
        <span class="step-number {isActive ? 'step-number--active' : ''}">
          {step.number}
        </span>
        <div class="text-left min-w-0">
          <p class="text-sm font-semibold {isActive ? 'text-brand-700 dark:text-brand-300' : 'text-slate-800 dark:text-slate-200'}">
            {step.title}
          </p>
          {#if isActive}
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {step.description}
            </p>
          {/if}
        </div>
      </button>
    {/each}
  </div>

  <!-- Right: preview panel -->
  <div class="lg:col-span-3">
    <div class="preview-shell">
      <!-- Faux browser chrome -->
      <div class="preview-chrome">
        <span class="w-2.5 h-2.5 rounded-full bg-red-400/70"></span>
        <span class="w-2.5 h-2.5 rounded-full bg-amber-400/70"></span>
        <span class="w-2.5 h-2.5 rounded-full bg-emerald-400/70"></span>
        <span class="preview-url">
          app.wisestackai.com/{slugify(steps[active].title)}
        </span>
      </div>

      <!-- Content area -->
      <div class="p-6 min-h-[340px] sm:min-h-[380px]">
        {#key active}
          <div class="fade-in">
            {#if active === 0}
              <!-- Browse Registry -->
              <div class="space-y-3">
                <div class="flex items-center justify-between mb-4">
                  <p class="panel-label">Model Registry</p>
                  <div class="h-6 w-32 rounded bg-slate-100 dark:bg-gray-800"></div>
                </div>
                {#each [
                  { name: "GPT-4o", provider: "OpenAI", cost: "$2.50", perf: "96.2", badge: "Top pick" },
                  { name: "Claude 3.5 Sonnet", provider: "Anthropic", cost: "$3.00", perf: "95.8", badge: "" },
                  { name: "Gemini 1.5 Pro", provider: "Google", cost: "$1.25", perf: "93.1", badge: "Budget" },
                  { name: "Llama 3.1 70B", provider: "Meta", cost: "$0.65", perf: "89.4", badge: "" },
                  { name: "Mistral Large", provider: "Mistral", cost: "$2.00", perf: "91.7", badge: "" },
                ] as row}
                  <div class="row-item">
                    <div class="row-avatar">{row.name.charAt(0)}</div>
                    <div class="flex-1 min-w-0">
                      <p class="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">{row.name}</p>
                      <p class="text-[10px] text-slate-400">{row.provider}</p>
                    </div>
                    <div class="text-right hidden sm:block">
                      <p class="text-[10px] text-slate-500 dark:text-slate-400">{row.cost}/1M tok</p>
                    </div>
                    <div class="w-12 text-right">
                      <p class="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{row.perf}</p>
                    </div>
                    {#if row.badge}
                      <span class="pill-brand">{row.badge}</span>
                    {/if}
                  </div>
                {/each}
              </div>

            {:else if active === 1}
              <!-- Create Preset -->
              <div class="space-y-5">
                <p class="panel-label mb-4">New Evaluation Preset</p>
                <div class="space-y-4">
                  <div>
                    <span class="field-label">Task Type</span>
                    <div class="flex gap-2 flex-wrap">
                      {#each ["RAG Q&A", "Summarization", "Code Gen", "Classification"] as tag, ti}
                        {@const selected = ti === 0}
                        <span class="tag {selected ? 'tag--selected' : 'tag--default'}">{tag}</span>
                      {/each}
                    </div>
                  </div>
                  <div>
                    <span class="field-label">Monthly Budget</span>
                    <div class="h-2 rounded-full bg-slate-100 dark:bg-gray-800 relative">
                      <div class="h-2 rounded-full bg-brand-500 w-3/5"></div>
                      <div class="slider-thumb border-brand-500" style="left: 60%"></div>
                    </div>
                    <div class="flex justify-between mt-1">
                      <span class="text-[10px] text-slate-400">$0</span>
                      <span class="text-[10px] font-semibold text-brand-600 dark:text-brand-400">$12,000/mo</span>
                      <span class="text-[10px] text-slate-400">$25,000</span>
                    </div>
                  </div>
                  <div>
                    <span class="field-label">Compliance Requirements</span>
                    <div class="flex gap-2 flex-wrap">
                      {#each ["SOC 2", "HIPAA", "GDPR", "Data residency"] as tag, ti}
                        {@const checked = ti === 0 || ti === 1}
                        <span class="tag {checked ? 'tag--checked' : 'tag--default'} flex items-center gap-1">
                          {#if checked}<span class="text-emerald-500">✓</span>{/if}
                          {tag}
                        </span>
                      {/each}
                    </div>
                  </div>
                  <div>
                    <span class="field-label">Max Latency (p95)</span>
                    <div class="h-2 rounded-full bg-slate-100 dark:bg-gray-800 relative">
                      <div class="h-2 rounded-full bg-amber-400 w-2/5"></div>
                      <div class="slider-thumb border-amber-400" style="left: 40%"></div>
                    </div>
                    <div class="flex justify-between mt-1">
                      <span class="text-[10px] text-slate-400">100ms</span>
                      <span class="text-[10px] font-semibold text-amber-600 dark:text-amber-400">500ms</span>
                      <span class="text-[10px] text-slate-400">2,000ms</span>
                    </div>
                  </div>
                </div>
              </div>

            {:else if active === 2}
              <!-- Upload Golden Dataset -->
              <div class="space-y-4">
                <p class="panel-label mb-4">Golden Dataset Upload</p>
                <div class="border-2 border-dashed border-brand-300 dark:border-brand-700 rounded-xl p-6 text-center bg-brand-50/30 dark:bg-brand-950/20">
                  <div class="w-10 h-10 mx-auto rounded-full bg-brand-100 dark:bg-brand-900 flex items-center justify-center text-brand-600 dark:text-brand-400 mb-3">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" /></svg>
                  </div>
                  <p class="text-xs font-semibold text-slate-700 dark:text-slate-200">Drop files here or click to browse</p>
                  <p class="text-[10px] text-slate-400 mt-1">JSON, CSV, or JSONL — up to 50 MB</p>
                </div>
                <div class="space-y-2 mt-2">
                  {#each [
                    { name: "customer-support-qa.jsonl", ext: "JSONL", size: "2.4 MB", done: true, progress: 100 },
                    { name: "legal-summarization.json", ext: "JSON", size: "1.8 MB", done: true, progress: 100 },
                    { name: "code-review-pairs.csv", ext: "CSV", size: "3.1 MB", done: false, progress: 72 },
                  ] as file}
                    <div class="row-item">
                      <div class="w-7 h-7 rounded bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-[9px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {file.ext}
                      </div>
                      <div class="flex-1 min-w-0">
                        <p class="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">{file.name}</p>
                        {#if file.done}
                          <p class="text-[10px] text-slate-400">{file.size}</p>
                        {:else}
                          <div class="h-1 rounded-full bg-slate-100 dark:bg-gray-800 mt-1">
                            <div class="h-1 rounded-full bg-brand-500" style="width: {file.progress}%"></div>
                          </div>
                        {/if}
                      </div>
                      {#if file.done}
                        <svg class="w-4 h-4 text-emerald-500 shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clip-rule="evenodd" /></svg>
                      {:else}
                        <span class="text-[10px] text-brand-600 dark:text-brand-400 font-medium shrink-0">{file.progress}%</span>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>

            {:else if active === 3}
              <!-- Run Evaluation -->
              <div class="space-y-4">
                <div class="flex items-center justify-between mb-4">
                  <p class="panel-label">Evaluation Results</p>
                  <span class="pill-success">Completed</span>
                </div>
                {#each [
                  { label: "Accuracy", scores: [96, 94, 88, 82], colors: ["bg-emerald-500", "bg-emerald-400", "bg-amber-400", "bg-amber-300"] },
                  { label: "Latency (p95)", scores: [78, 92, 95, 88], colors: ["bg-amber-400", "bg-emerald-400", "bg-emerald-500", "bg-emerald-400"] },
                  { label: "Cost Efficiency", scores: [60, 72, 95, 98], colors: ["bg-red-400", "bg-amber-400", "bg-emerald-500", "bg-emerald-500"] },
                  { label: "Compliance", scores: [100, 100, 85, 70], colors: ["bg-emerald-500", "bg-emerald-500", "bg-amber-400", "bg-red-400"] },
                ] as metric}
                  <div>
                    <div class="flex justify-between mb-1.5">
                      <span class="field-label mb-0!">{metric.label}</span>
                    </div>
                    <div class="flex gap-1.5">
                      {#each metric.scores as score, si}
                        <div class="flex-1">
                          <div class="h-2 rounded-full bg-slate-100 dark:bg-gray-800">
                            <div class="h-2 rounded-full {metric.colors[si]}" style="width: {score}%"></div>
                          </div>
                          <p class="text-[9px] text-slate-400 mt-0.5 text-center">{score}%</p>
                        </div>
                      {/each}
                    </div>
                  </div>
                {/each}
                <div class="flex gap-3 mt-2 pt-3 border-t border-slate-100 dark:border-gray-800">
                  {#each ["GPT-4o", "Claude 3.5", "Gemini Pro", "Llama 70B"] as name}
                    <div class="flex-1 text-center">
                      <div class="row-avatar mx-auto">{name.charAt(0)}</div>
                      <p class="text-[9px] text-slate-500 dark:text-slate-400 mt-1 truncate">{name}</p>
                    </div>
                  {/each}
                </div>
              </div>

            {:else if active === 4}
              <!-- Get Recommendation -->
              <div class="space-y-4">
                <p class="panel-label mb-4">Recommendations</p>
                <div class="grid grid-cols-3 gap-3">
                  {#each [
                    { tier: "Performance", model: "GPT-4o", score: "96.2", cost: "$2.50/1M", highlight: true },
                    { tier: "Balanced", model: "Claude 3.5 Sonnet", score: "95.8", cost: "$3.00/1M", highlight: false },
                    { tier: "Budget", model: "Gemini 1.5 Pro", score: "93.1", cost: "$1.25/1M", highlight: false },
                  ] as rec}
                    <div class="rec-card {rec.highlight ? 'rec-card--highlight' : 'rec-card--default'}">
                      {#if rec.highlight}
                        <span class="rec-badge">BEST FIT</span>
                      {/if}
                      <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mt-1">{rec.tier}</p>
                      <p class="text-sm font-bold text-slate-800 dark:text-slate-100 mt-2">{rec.model}</p>
                      <p class="text-2xl font-bold text-brand-600 dark:text-brand-400 mt-1">{rec.score}</p>
                      <p class="text-[10px] text-slate-400 dark:text-slate-500">overall score</p>
                      <div class="mt-3 pt-2 border-t border-slate-100 dark:border-gray-800">
                        <p class="text-[10px] text-slate-500 dark:text-slate-400">{rec.cost} tokens</p>
                      </div>
                    </div>
                  {/each}
                </div>
                <div class="flex items-center gap-2 mt-2 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                  <svg class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clip-rule="evenodd" /></svg>
                  <p class="text-[10px] text-emerald-700 dark:text-emerald-300">All 3 options pass SOC 2 + HIPAA compliance checks</p>
                </div>
              </div>

            {:else if active === 5}
              <!-- Monitor Drift -->
              <div class="space-y-4">
                <div class="flex items-center justify-between mb-4">
                  <p class="panel-label">Drift Monitor</p>
                  <span class="text-[10px] font-medium text-slate-500 dark:text-slate-400">Last checked 4m ago</span>
                </div>
                {#each [
                  { title: "GPT-4o pricing decreased", detail: "$5.00 → $2.50/1M input tokens", time: "2h ago", severity: "info" },
                  { title: "Claude 3.5 context window expanded", detail: "200K → 300K tokens", time: "1d ago", severity: "info" },
                  { title: "Llama 3.1 performance regression", detail: "Accuracy dropped 3.2% on your golden dataset", time: "3d ago", severity: "warning" },
                  { title: "GPT-3.5 Turbo end-of-life announced", detail: "Sunset date: March 2026", time: "5d ago", severity: "danger" },
                ] as event}
                  <div class="drift-row drift-row--{event.severity}">
                    <div class="drift-icon drift-icon--{event.severity}">
                      {#if event.severity === "info"}
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z" clip-rule="evenodd" /></svg>
                      {:else if event.severity === "warning"}
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clip-rule="evenodd" /></svg>
                      {:else}
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5Zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clip-rule="evenodd" /></svg>
                      {/if}
                    </div>
                    <div class="min-w-0 flex-1">
                      <p class="text-[11px] font-semibold text-slate-800 dark:text-slate-200">{event.title}</p>
                      <p class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{event.detail}</p>
                    </div>
                    <span class="text-[9px] text-slate-400 dark:text-slate-500 shrink-0">{event.time}</span>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/key}
      </div>
    </div>
  </div>
</div>

<style>
  /* Step cards */
  .step-card {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-radius: 0.75rem;
    border: 1px solid transparent;
    cursor: pointer;
    transition: all 0.2s;
    text-align: left;
    background: transparent;
  }

  .step-card:hover {
    background: oklch(0.97 0.01 260 / 0.5);
  }
  :global(.dark) .step-card:hover {
    background: oklch(0.23 0.1 260 / 0.3);
  }

  .step-card--active {
    background: white;
    border-color: oklch(0.87 0.06 260);
    box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.06);
  }
  :global(.dark) .step-card--active {
    background: oklch(0.23 0.1 260 / 0.3);
    border-color: oklch(0.42 0.2 260);
  }

  .step-number {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 9999px;
    font-size: 0.75rem;
    font-weight: 700;
    flex-shrink: 0;
    margin-top: 0.125rem;
    background: oklch(0.93 0.03 260);
    color: oklch(0.48 0.2 260);
  }
  :global(.dark) .step-number {
    background: oklch(0.23 0.1 260);
    color: oklch(0.67 0.15 260);
  }

  .step-number--active {
    background: oklch(0.48 0.2 260);
    color: white;
  }
  :global(.dark) .step-number--active {
    background: oklch(0.55 0.2 260);
    color: white;
  }

  /* Preview shell */
  .preview-shell {
    border-radius: 1rem;
    border: 1px solid oklch(0.9 0.01 260 / 0.7);
    background: white;
    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
    overflow: hidden;
  }
  :global(.dark) .preview-shell {
    border-color: oklch(0.35 0.05 260 / 0.7);
    background: oklch(0.18 0.02 260);
  }

  .preview-chrome {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid oklch(0.95 0.005 260);
    background: oklch(0.98 0.005 260);
  }
  :global(.dark) .preview-chrome {
    border-bottom-color: oklch(0.22 0.02 260);
    background: oklch(0.15 0.02 260);
  }

  .preview-url {
    margin-left: 0.75rem;
    flex: 1;
    height: 1.25rem;
    border-radius: 0.25rem;
    background: oklch(0.95 0.005 260);
    font-size: 10px;
    color: oklch(0.6 0.02 260);
    display: flex;
    align-items: center;
    padding: 0 0.5rem;
    font-family: ui-monospace, monospace;
  }
  :global(.dark) .preview-url {
    background: oklch(0.22 0.02 260);
    color: oklch(0.5 0.02 260);
  }

  /* Shared panel elements */
  .panel-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: oklch(0.55 0.02 260);
  }
  :global(.dark) .panel-label {
    color: oklch(0.6 0.02 260);
  }

  .field-label {
    display: block;
    font-size: 11px;
    font-weight: 500;
    color: oklch(0.5 0.02 260);
    margin-bottom: 0.375rem;
  }
  :global(.dark) .field-label {
    color: oklch(0.65 0.02 260);
  }

  .row-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    border-radius: 0.5rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid oklch(0.95 0.005 260);
    transition: border-color 0.15s;
  }
  .row-item:hover {
    border-color: oklch(0.87 0.06 260);
  }
  :global(.dark) .row-item {
    border-color: oklch(0.25 0.02 260);
  }
  :global(.dark) .row-item:hover {
    border-color: oklch(0.42 0.2 260);
  }

  .row-avatar {
    width: 2rem;
    height: 2rem;
    border-radius: 0.5rem;
    background: oklch(0.97 0.01 260);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    color: oklch(0.48 0.2 260);
    flex-shrink: 0;
  }
  :global(.dark) .row-avatar {
    background: oklch(0.23 0.1 260);
    color: oklch(0.67 0.15 260);
  }

  .pill-brand {
    font-size: 9px;
    font-weight: 600;
    background: oklch(0.93 0.03 260);
    color: oklch(0.42 0.2 260);
    padding: 0.125rem 0.375rem;
    border-radius: 9999px;
  }
  :global(.dark) .pill-brand {
    background: oklch(0.3 0.13 260);
    color: oklch(0.78 0.1 260);
  }

  .pill-success {
    font-size: 10px;
    font-weight: 500;
    background: oklch(0.95 0.05 155);
    color: oklch(0.45 0.15 155);
    padding: 0.125rem 0.5rem;
    border-radius: 9999px;
  }
  :global(.dark) .pill-success {
    background: oklch(0.25 0.08 155 / 0.3);
    color: oklch(0.7 0.12 155);
  }

  /* Tags */
  .tag {
    font-size: 10px;
    padding: 0.25rem 0.625rem;
    border-radius: 9999px;
    border: 1px solid transparent;
  }

  .tag--selected {
    background: oklch(0.48 0.2 260);
    color: white;
    border-color: oklch(0.48 0.2 260);
  }

  .tag--default {
    background: white;
    color: oklch(0.5 0.02 260);
    border-color: oklch(0.9 0.01 260);
  }
  :global(.dark) .tag--default {
    background: oklch(0.22 0.02 260);
    color: oklch(0.65 0.02 260);
    border-color: oklch(0.3 0.02 260);
  }

  .tag--checked {
    background: oklch(0.95 0.05 155);
    color: oklch(0.4 0.15 155);
    border-color: oklch(0.85 0.08 155);
  }
  :global(.dark) .tag--checked {
    background: oklch(0.25 0.08 155 / 0.3);
    color: oklch(0.7 0.12 155);
    border-color: oklch(0.35 0.1 155);
  }

  .slider-thumb {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 1rem;
    height: 1rem;
    border-radius: 9999px;
    background: white;
    border-width: 2px;
    border-style: solid;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.1);
  }
  :global(.dark) .slider-thumb {
    background: oklch(0.85 0.02 260);
  }

  /* Recommendation cards */
  .rec-card {
    border-radius: 0.75rem;
    border: 1px solid transparent;
    padding: 0.75rem;
    text-align: center;
    position: relative;
    transition: all 0.15s;
  }

  .rec-card--highlight {
    border-color: oklch(0.78 0.1 260);
    box-shadow: 0 0 0 2px oklch(0.55 0.2 260 / 0.2);
    background: oklch(0.97 0.01 260 / 0.3);
  }
  :global(.dark) .rec-card--highlight {
    border-color: oklch(0.42 0.2 260);
    box-shadow: 0 0 0 2px oklch(0.55 0.2 260 / 0.15);
    background: oklch(0.23 0.1 260 / 0.2);
  }

  .rec-card--default {
    border-color: oklch(0.9 0.01 260);
  }
  :global(.dark) .rec-card--default {
    border-color: oklch(0.3 0.02 260);
  }

  .rec-badge {
    position: absolute;
    top: -0.5rem;
    left: 50%;
    transform: translateX(-50%);
    font-size: 8px;
    font-weight: 700;
    background: oklch(0.48 0.2 260);
    color: white;
    padding: 0.125rem 0.5rem;
    border-radius: 9999px;
  }

  /* Drift rows */
  .drift-row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    border-radius: 0.5rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid transparent;
    transition: all 0.15s;
  }

  .drift-row--info {
    border-color: oklch(0.85 0.06 230);
    background: oklch(0.97 0.02 230 / 0.5);
  }
  :global(.dark) .drift-row--info {
    border-color: oklch(0.35 0.1 230);
    background: oklch(0.2 0.04 230 / 0.2);
  }

  .drift-row--warning {
    border-color: oklch(0.88 0.08 80);
    background: oklch(0.97 0.02 80 / 0.5);
  }
  :global(.dark) .drift-row--warning {
    border-color: oklch(0.4 0.1 80);
    background: oklch(0.25 0.04 80 / 0.2);
  }

  .drift-row--danger {
    border-color: oklch(0.85 0.08 25);
    background: oklch(0.97 0.02 25 / 0.5);
  }
  :global(.dark) .drift-row--danger {
    border-color: oklch(0.4 0.1 25);
    background: oklch(0.25 0.04 25 / 0.2);
  }

  .drift-icon {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 9999px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-top: 0.125rem;
  }

  .drift-icon--info {
    background: oklch(0.92 0.04 230);
    color: oklch(0.5 0.15 230);
  }
  :global(.dark) .drift-icon--info {
    background: oklch(0.3 0.1 230);
    color: oklch(0.7 0.12 230);
  }

  .drift-icon--warning {
    background: oklch(0.92 0.06 80);
    color: oklch(0.55 0.15 80);
  }
  :global(.dark) .drift-icon--warning {
    background: oklch(0.3 0.1 80);
    color: oklch(0.7 0.12 80);
  }

  .drift-icon--danger {
    background: oklch(0.92 0.06 25);
    color: oklch(0.5 0.15 25);
  }
  :global(.dark) .drift-icon--danger {
    background: oklch(0.3 0.1 25);
    color: oklch(0.7 0.12 25);
  }

  /* Animation */
  .fade-in {
    animation: fadeIn 0.25s ease-out;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
</style>
