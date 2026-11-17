<script lang="ts">
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";

	interface Asset {
		kind: "image" | "audio" | "video";
		url: string;
		mimeType?: string;
		alt?: string;
		posterUrl?: string;
	}

	interface MatchOutput {
		inferenceId: string;
		text?: string;
		assets?: Asset[];
		error?: string;
	}

	interface MatchModel {
		inferenceId: string;
		displayName: string;
	}

	interface EvalResult {
		sampleIndex: number;
		modelId: string;
		input: string;
		expectedOutput: string;
		actualOutput: string;
		scores: Record<string, number>;
	}

	interface ExampleDetail {
		title: string;
		description: string;
		status: string;
		error?: string;
		setup?: {
			prompt?: string;
			metrics?: string[];
			modelNames: string[];
			judgeModelId?: string;
			runner?: "mock" | "live";
		};
		snapshot?: {
			prompt?: string;
			judgeModelId?: string;
			metrics?: string[];
			modelNames?: string[];
			models?: MatchModel[];
			outputs?: MatchOutput[];
			results?: EvalResult[];
		};
	}

	interface Props {
		kind: "evaluation" | "model-match";
		scenarioId: string;
	}

	let { kind, scenarioId }: Props = $props();

	let example = $state<ExampleDetail | null>(null);
	let error = $state<string | null>(null);
	let loading = $state(true);

	const pathKind = $derived(kind === "evaluation" ? "evaluations" : "model-matches");

	$effect(() => {
		loading = true;
		error = null;
		void fetch(`/api/examples/${pathKind}/${scenarioId}`)
			.then(async (res) => {
				const body = (await res.json()) as { example?: ExampleDetail; error?: string };
				if (!res.ok) {
					error = body.error ?? "This example is not ready.";
					return;
				}
				example = body.example ?? null;
			})
			.catch(() => {
				error = "This example is not ready.";
			})
			.finally(() => {
				loading = false;
			});
	});

	function modelName(output: MatchOutput, models: MatchModel[]): string {
		return models.find((model) => model.inferenceId === output.inferenceId)?.displayName ?? output.inferenceId;
	}
</script>

{#if loading}
	<p class="text-sm text-slate-500">Loading example…</p>
{:else if error}
	<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
{:else if example}
	<header class="mb-6">
		<p class="text-xs font-medium uppercase tracking-wide text-slate-500">Example</p>
		<h1 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{example.title}</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{example.description}</p>
		{#if example.setup?.runner === "mock"}
			<p class="mt-2 text-sm text-slate-500">Sample output. No model was called.</p>
		{/if}
		{#if example.setup?.modelNames?.length}
			<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">
				Models: {example.setup.modelNames.join(", ")}
			</p>
		{/if}
		{#if example.snapshot?.judgeModelId || example.setup?.judgeModelId}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
				Judge model: {example.snapshot?.judgeModelId ?? example.setup?.judgeModelId}
			</p>
		{/if}
	</header>

	{#if example.setup?.prompt}
		<section class="mb-6">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Prompt</h2>
			<p class="mt-1 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{example.setup.prompt}</p>
		</section>
	{/if}

	{#if kind === "model-match" && example.snapshot?.outputs}
		<div class="grid gap-4 lg:grid-cols-3">
			{#each example.snapshot.outputs as output (output.inferenceId)}
				<article class="rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
						{modelName(output, example.snapshot?.models ?? [])}
					</h2>
					{#if output.error}
						<p class="mt-2 text-sm text-red-600 dark:text-red-400">{output.error}</p>
					{:else}
						<div class="mt-3">
							<GeneratedOutput text={output.text} assets={output.assets ?? []} />
						</div>
					{/if}
				</article>
			{/each}
		</div>
	{/if}

	{#if kind === "evaluation" && example.snapshot?.results}
		<div class="space-y-3">
			{#each example.snapshot.results as row (`${row.modelId}-${row.sampleIndex}`)}
				<article class="rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
					<p class="text-xs text-slate-500">Sample {row.sampleIndex + 1} · {row.modelId}</p>
					<p class="mt-2 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{row.actualOutput}</p>
					{#if Object.keys(row.scores).length > 0}
						<p class="mt-2 text-xs text-slate-500">
							{Object.entries(row.scores)
								.map(([name, score]) => `${name} ${score}`)
								.join(" · ")}
						</p>
					{/if}
				</article>
			{/each}
		</div>
	{/if}
{/if}
