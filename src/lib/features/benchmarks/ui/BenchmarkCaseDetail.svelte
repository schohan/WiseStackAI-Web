<script lang="ts">
	import type { Snippet } from "svelte";
	import { parseTicketRoutingOutput } from "../workflows/runs/ticket-routing";
	import { inputPreview } from "./production-benchmark-analysis";
	import { markMissingWords } from "../workflows/runtime/text-overlap";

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
		/** Shown first, e.g. the example's tags. */
		meta?: Snippet;
		/** Mark the expected words that the highlighted output leaves out (overlap-scored runs). */
		highlightMissing?: boolean;
		/** Which output the marks follow; pointing at or focusing another output moves them there. */
		highlightIndex?: number;
		onhighlight?: (index: number) => void;
	}
	let {
		input,
		expectedOutput,
		outputs,
		routing = false,
		inspectedOutputId,
		showInput = true,
		outputSummary,
		executionDetails,
		meta,
		highlightMissing = false,
		highlightIndex = 0,
		onhighlight,
	}: Props = $props();
	const highlighted = $derived(highlightMissing && expectedOutput.trim() ? outputs[highlightIndex] : undefined);
	const expectedPieces = $derived(highlighted ? markMissingWords(highlighted.output, expectedOutput) : null);
	const missingCount = $derived(expectedPieces?.filter((piece) => piece.missing).length ?? 0);
	const expected = $derived(routing ? parseTicketRoutingOutput(expectedOutput) : null);
	const fields = ["topic", "queue"] as const;
</script>

<div class="@container space-y-4">
	{@render meta?.()}
	{#if showInput}
		<div>
			<p class="text-sm font-medium text-ink">Input</p>
			<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm text-ink">{inputPreview(input)}</p>
		</div>
	{/if}
	<div>
		<p class="text-sm font-medium text-ink">Expected output</p>
		<p class="mt-1 wrap-anywhere whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm text-ink">{#if expectedPieces}{#each expectedPieces as piece, index (index)}{#if piece.missing}<mark class="text-mark">{piece.text}</mark>{:else}{piece.text}{/if}{/each}{:else}{expectedOutput || "No expected output"}{/if}</p>
		{#if highlighted}
			<p class="mt-1 text-xs text-ink-subtle" aria-live="polite">
				{#if missingCount === 0}
					{highlighted.label} uses every word of the expected answer.
				{:else}
					<mark class="text-mark">Marked</mark> words are missing from {highlighted.label}'s answer{outputs.length > 1 ? ". Tap or point at another answer to compare." : "."}
				{/if}
			</p>
		{/if}
	</div>
	<div class="min-w-0">
		<p class="text-sm font-medium text-ink">{outputs.length === 1 ? "Model output" : "Model outputs"}</p>
		<div class="mt-1 grid items-start gap-3 {outputs.length > 1 ? '@2xl:grid-cols-2' : ''}">
			{#each outputs as { id, label, output, scores }, index (id ?? index)}	
				{@const actual = expected ? parseTicketRoutingOutput(output) : null}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Pointing at or focusing an answer only moves the expected-output marks; nothing is activated.) -->
				<article
					{id}
					tabindex="-1"
					aria-label={label}
					class="min-w-0 scroll-mt-20 rounded-lg border bg-surface p-3 {highlighted && outputs.length > 1 && index === highlightIndex ? 'border-amber-400 dark:border-amber-500/60' : 'border-line'} {id && id === inspectedOutputId ? 'ring-2 ring-inset ring-brand-500' : ''}"
					onpointerenter={() => onhighlight?.(index)}
					onfocusin={() => onhighlight?.(index)}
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
