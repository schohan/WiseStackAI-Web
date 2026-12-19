<script lang="ts">
	/** The model that scores the answers: what it is now, why, and a search to change it. */
	import ChoiceCard from "../../../../components/ui/ChoiceCard.svelte";
	import { formatModelPrice } from "../../../find/model-pricing";
	import { matchesSearch } from "../../../find/project-tab-views";
	import type { RegistryModelForMatch } from "../../../find/scenario-model-match";
	import { suggestedJudges } from "./judge-choice";

	/** Models listed at once; searching finds the rest. */
	const SHOWN = 8;

	interface Props {
		models: RegistryModelForMatch[];
		loading: boolean;
		value: string;
		candidateIds: ReadonlySet<string>;
		/** Why the current judge was picked, when the person didn't pick it. */
		reason?: string | null;
		/** Names of the scores it gives. */
		scores: string[];
		/** The judge of the copied benchmark can't be used any more. */
		copiedUnavailable?: boolean;
		disabled?: boolean;
		onchange: (modelId: string) => void;
	}

	let { models, loading, value, candidateIds, reason = null, scores, copiedUnavailable = false, disabled = false, onchange }: Props = $props();
	const uid = $props.id();

	let open = $state(false);
	let query = $state("");
	let changeButton = $state<HTMLButtonElement>();

	const current = $derived(models.find((model) => model._id === value) ?? null);
	const choosing = $derived(open || (!current && !loading));
	const suggested = $derived(suggestedJudges(models));
	const found = $derived(
		query.trim()
			? models.filter((model) => matchesSearch(query, [model.displayName, model.identifier]))
			: [...suggested, ...models.filter((model) => !suggested.includes(model) && model._id === value)],
	);
	const price = (model: RegistryModelForMatch) => (model.pricing ? formatModelPrice(model.pricing) : undefined);

	function choose(id: string) {
		onchange(id);
	}

	function close() {
		open = false;
		query = "";
		changeButton?.focus();
	}
</script>

<section id="run-judge" tabindex="-1" aria-label="Judge model" class="space-y-2 outline-none">
	<h4 class="form-label">Judge model</h4>
	<p class="text-xs text-ink-subtle">
		Reads every answer and scores {new Intl.ListFormat("en").format(scores)}. It sees your cases, and one of the models you compare can't be ranked if it is also the judge.
	</p>
	{#if copiedUnavailable}
		<p class="notice notice--warning">The copied benchmark's judge is no longer available. Choose another.</p>
	{/if}
	{#if loading}
		<p class="text-sm text-ink-subtle" role="status">Loading models…</p>
	{:else}
		{#if current}
			<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
				<div class="min-w-0">
					<p class="text-sm font-medium text-ink wrap-anywhere">{current.displayName}</p>
					<p class="text-xs text-ink-muted">{price(current)}</p>
					{#if reason}<p class="text-xs text-ink-muted">{reason}</p>{/if}
				</div>
				<button bind:this={changeButton} type="button" class="btn btn--secondary btn--sm" {disabled} aria-expanded={open} onclick={() => (open ? close() : (open = true))}>
					{open ? "Done" : "Change"}
				</button>
			</div>
			{#if candidateIds.has(current._id)}
				<p class="notice notice--warning">{current.displayName} is also being compared, so it will be left out of the ranking.</p>
			{/if}
		{/if}
		{#if choosing}
			<input type="search" class="form-input" placeholder="Search {models.length} models" aria-label="Search judge models" {disabled} bind:value={query} />
			<fieldset class="space-y-2">
				<legend class="eyebrow mb-1">{query.trim() ? "Matches" : "Suggested"}</legend>
				{#each found.slice(0, SHOWN) as model (model._id)}
					<ChoiceCard name="judge-{uid}" title={model.displayName} fact={price(model)}
						detail={candidateIds.has(model._id) ? "Also being compared, so it would be left out of the ranking." : undefined}
						checked={model._id === value} {disabled} onchange={() => choose(model._id)} />
				{:else}
					<p class="text-sm text-ink-muted">{query.trim() ? "No models match." : "None of the suggested judges is available. Search for another."}</p>
				{/each}
				{#if found.length > SHOWN}<p class="text-xs text-ink-subtle">{found.length - SHOWN} more. Search to narrow them down.</p>{/if}
			</fieldset>
		{/if}
	{/if}
</section>
