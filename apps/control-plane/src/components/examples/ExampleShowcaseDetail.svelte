<script lang="ts">
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import EvaluationCaseDetail from "../../lib/features/evaluations/ui/EvaluationCaseDetail.svelte";
	import { TICKET_ROUTING_EXAMPLE, TICKET_ROUTING_SCENARIO_ID } from "../../lib/features/evaluations/workflows/runs/ticket-routing";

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
		modelName?: string;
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
			modelIds?: string[];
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
	const routing = $derived(kind === "evaluation" && scenarioId === TICKET_ROUTING_SCENARIO_ID);
	const savedCases = $derived.by(() => {
		const bySample = new Map<number, EvalResult[]>();
		for (const row of example?.snapshot?.results ?? []) {
			const rows = bySample.get(row.sampleIndex);
			if (rows) rows.push(row);
			else bySample.set(row.sampleIndex, [row]);
		}
		return [...bySample.values()].sort((left, right) => left[0].sampleIndex - right[0].sampleIndex);
	});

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

	function evaluationModelName(row: EvalResult): string {
		const index = example?.setup?.modelIds?.indexOf(row.modelId) ?? -1;
		return row.modelName || example?.setup?.modelNames[index] || row.modelId;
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

	{#if routing}
		<section class="card card-body mb-6 space-y-3">
			<h2 class="font-semibold">A billing ticket sent to the wrong queue</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">Illustrative outputs</p>
			<EvaluationCaseDetail
				input={TICKET_ROUTING_EXAMPLE.input}
				expectedOutput={TICKET_ROUTING_EXAMPLE.expectedOutput}
				outputs={[
					{ label: "Correctly routed", output: TICKET_ROUTING_EXAMPLE.expectedOutput },
					{ label: "Misrouted", output: TICKET_ROUTING_EXAMPLE.incorrectOutput },
				]}
				routing
			/>
		</section>
	{/if}

	{#if kind === "model-match" && example.setup?.prompt}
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

	{#if kind === "evaluation" && savedCases.length}
		<section class="space-y-3">
			<h2 class="font-semibold">Saved example results</h2>
			{#each savedCases as rows (rows[0].sampleIndex)}
				<article class="card card-body space-y-3">
					<h3 class="text-sm font-semibold">Case {rows[0].sampleIndex + 1}</h3>
					<EvaluationCaseDetail input={rows[0].input} expectedOutput={rows[0].expectedOutput} {routing}
						outputs={rows.map((row) => ({ label: evaluationModelName(row), output: row.actualOutput, scores: row.scores }))} />
				</article>
			{/each}
		</section>
	{/if}
{/if}
