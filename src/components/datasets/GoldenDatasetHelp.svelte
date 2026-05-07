<script lang="ts">
	interface Props {
		variant?: "full" | "compact";
	}

	let { variant = "full" }: Props = $props();

	const base = "/samples/golden-datasets";

	const templates = [
		{ label: "JSON template", file: "golden-dataset-template.json" },
		{ label: "CSV template", file: "golden-dataset-template.csv" },
	] as const;

	const samples = [
		{
			title: "Content moderation",
			desc: "Binary policy labels for harm or policy violations.",
			file: "sample-content-moderation.json",
		},
		{
			title: "Customer support",
			desc: "Reference replies for accuracy and tone scoring.",
			file: "sample-customer-support.json",
		},
		{
			title: "Structured extraction",
			desc: "JSON-shaped expected outputs for entity or slot filling.",
			file: "sample-structured-labels.json",
		},
	] as const;
</script>

{#if variant === "compact"}
	<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3 text-left">
		<p class="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Golden dataset format</p>
		<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">
			Each row needs <code class="text-slate-600 dark:text-slate-300">input</code> and
			<code class="text-slate-600 dark:text-slate-300">expectedOutput</code> strings; optional
			<code class="text-slate-600 dark:text-slate-300">evaluationCriteria</code>.
		</p>
		<div class="flex flex-wrap gap-2 justify-center">
			{#each templates as t (t.file)}
				<a
					href="{base}/{t.file}"
					download={t.file}
					class="btn btn--secondary text-xs py-1.5 px-2.5"
				>
					{t.label}
				</a>
			{/each}
		</div>
	</div>
{:else}
	<div class="card p-5 border border-slate-200/80 dark:border-gray-700">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-1">Golden dataset structure</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
			Upload JSON (array of objects) or CSV. Evaluations run each <strong class="font-medium text-slate-800 dark:text-slate-200">input</strong> through your
			model and compare to <strong class="font-medium text-slate-800 dark:text-slate-200">expectedOutput</strong> using the scenario’s scorer. Optional
			<strong class="font-medium text-slate-800 dark:text-slate-200">evaluationCriteria</strong> tags rows for rubrics or filters.
		</p>

		<ul class="text-sm text-slate-600 dark:text-slate-400 space-y-1.5 mb-5 list-disc pl-5">
			<li><span class="font-mono text-xs text-slate-700 dark:text-slate-300">input</span> — prompt, user message, or document snippet to evaluate.</li>
			<li>
				<span class="font-mono text-xs text-slate-700 dark:text-slate-300">expectedOutput</span> — reference answer or label (non-empty string). Encode structured
				gold as JSON text when needed.
			</li>
			<li>
				<span class="font-mono text-xs text-slate-700 dark:text-slate-300">evaluationCriteria</span> — optional string array for tagging or weighted scoring.
			</li>
		</ul>

		<div class="space-y-4">
			<div>
				<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Templates</h3>
				<div class="flex flex-wrap gap-2">
					{#each templates as t (t.file)}
						<a href="{base}/{t.file}" download={t.file} class="btn btn--secondary text-sm">
							<svg class="w-4 h-4 mr-1.5 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
								/>
							</svg>
							{t.label}
						</a>
					{/each}
				</div>
			</div>

			<div>
				<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Sample datasets</h3>
				<ul class="grid gap-2 sm:grid-cols-3">
					{#each samples as s (s.file)}
						<li class="rounded-lg border border-slate-200 dark:border-gray-700 p-3 bg-slate-50/50 dark:bg-gray-900/30">
							<p class="text-sm font-medium text-slate-900 dark:text-white">{s.title}</p>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">{s.desc}</p>
							<a
								href="{base}/{s.file}"
								download={s.file}
								class="text-sm text-blue-600 dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-1"
							>
								Download
								<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
								</svg>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</div>
{/if}
