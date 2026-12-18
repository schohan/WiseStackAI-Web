<script lang="ts">
	import type { Snippet } from "svelte";
	import { parseTicketRoutingOutput } from "../workflows/runs/ticket-routing";
	import { inputPreview } from "./production-benchmark-analysis";

	interface Props {
		input: string;
		expectedOutput: string;
		outputs: { id?: string; label: string; output: string; scores?: Record<string, number> }[];
		routing?: boolean;
		inspectedOutputId?: string | null;
		/** Hide the input when the caller already shows it in full. */
		showInput?: boolean;
		/** Shown under each output's name, before the output: its scores. */
		outputSummary?: Snippet<[number]>;
		executionDetails?: Snippet<[number]>;
	}
	let { input, expectedOutput, outputs, routing = false, inspectedOutputId, showInput = true, outputSummary, executionDetails }: Props = $props();
	const expected = $derived(routing ? parseTicketRoutingOutput(expectedOutput) : null);
	const fields = ["topic", "queue"] as const;
</script>

<div class="@container space-y-4">
	{#if showInput}
		<div>
			<p class="text-sm font-medium text-ink">Input</p>
			<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm text-ink">{inputPreview(input)}</p>
		</div>
	{/if}
	<div>
		<p class="text-sm font-medium text-ink">Expected output</p>
		<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm text-ink">{expectedOutput || "No expected output"}</p>
	</div>
	<div class="min-w-0">
		<p class="text-sm font-medium text-ink">{outputs.length === 1 ? "Model output" : "Model outputs"}</p>
		<div class="mt-1 grid items-start gap-3 {outputs.length > 1 ? '@2xl:grid-cols-2' : ''}">
			{#each outputs as { id, label, output, scores }, index (id ?? index)}	
				{@const actual = expected ? parseTicketRoutingOutput(output) : null}
				<article
					{id}
					tabindex="-1"
					aria-label={label}
					class="min-w-0 scroll-mt-20 rounded-lg border border-line bg-surface p-3 {id && id === inspectedOutputId ? 'ring-2 ring-inset ring-brand-500' : ''}"
				>
					<p class="wrap-anywhere text-sm font-semibold text-ink">{label}</p>
					{@render outputSummary?.(index)}
					<p class="mt-2 wrap-anywhere whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm text-ink">{output || "No output"}</p>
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
						<p class="mt-2 text-xs text-ink-subtle">
							{Object.entries(scores).map(([metric, score]) => `${metric} ${score}`).join(" · ")}
						</p>
					{/if}
					{@render executionDetails?.(index)}
				</article>
			{/each}
		</div>
	</div>
</div>
