<script lang="ts">
	import type { Snippet } from "svelte";
	import { parseTicketRoutingOutput } from "../../lib/features/evaluations/workflows/runs/ticket-routing";
	import { inputPreview } from "./production-evaluation-analysis";

	interface Props {
		input: string;
		expectedOutput: string;
		outputs: { id?: string; label: string; output: string; scores?: Record<string, number> }[];
		routing?: boolean;
		inspectedOutputId?: string | null;
		executionDetails?: Snippet<[number]>;
	}
	let { input, expectedOutput, outputs, routing = false, inspectedOutputId, executionDetails }: Props = $props();
	const expected = $derived(routing ? parseTicketRoutingOutput(expectedOutput) : null);
	const fields = ["topic", "queue"] as const;
</script>

<div class="@container space-y-3">
	<div>
		<p class="text-sm font-medium">Input</p>
		<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800/50">{inputPreview(input)}</p>
	</div>
	<div class="grid items-start gap-3 @lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
		<div class="min-w-0">
			<p class="text-sm font-medium">Expected output</p>
			<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800/50">{expectedOutput || "No expected output"}</p>
		</div>
		<div class="min-w-0 space-y-2">
			<p class="text-sm font-medium">Model outputs</p>
			{#each outputs as { id, label, output, scores }, index (id ?? index)}	
				{@const actual = expected ? parseTicketRoutingOutput(output) : null}
				<article
					{id}
					tabindex="-1"
					aria-label={label}
					class="min-w-0 scroll-mt-20 rounded-lg border border-slate-200 p-3 dark:border-gray-700 {id && id === inspectedOutputId ? 'ring-2 ring-inset ring-brand-500' : ''}"
				>
					<p class="wrap-anywhere text-sm font-medium">{label}</p>
					<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800/50">{output || "No output"}</p>
					{#if expected}
						{#if !actual || scores?.routing_valid_output === 0}
							<p class="mt-2 text-xs font-medium text-red-700 dark:text-red-400">Invalid routing output</p>
						{:else}
							<ul class="mt-2 space-y-1 text-xs">
								{#each fields as field (field)}
									{@const score = scores?.[`routing_${field}_match`]}
									{@const matches = score === undefined ? actual[field] === expected[field] : score === 1}
									<li class={matches ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
										<span class="capitalize">{field}</span> {matches ? "matches" : `should be ${expected[field]}`}
									</li>
								{/each}
							</ul>
						{/if}
					{:else if scores}
						<p class="mt-2 text-xs text-slate-500">
							{Object.entries(scores).map(([metric, score]) => `${metric} ${score}`).join(" · ")}
						</p>
					{/if}
					{@render executionDetails?.(index)}
				</article>
			{/each}
		</div>
	</div>
</div>
