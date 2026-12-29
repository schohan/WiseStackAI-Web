<script lang="ts">
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";
	import { canQuickCompareScenario, groupScenariosByCategory } from "../../lib/find/quick-compare-scenarios";

	interface Props {
		scenarios: BenchmarkScenarioSummary[];
		/** Scenarios this project's comparisons used, newest first. Shown as chips after General. */
		recentIds: string[];
		/** Null means General. */
		selectedId: string | null;
		onselect: (id: string | null) => void;
		disabled?: boolean;
	}

	let { scenarios, recentIds, selectedId, onselect, disabled = false }: Props = $props();

	const byId = $derived(new Map(scenarios.map((scenario) => [scenario.id, scenario])));
	/** General, the recent scenarios, and the selected one when it came from the full list. */
	const chips = $derived(
		[...new Set([...recentIds.filter(canQuickCompareScenario).slice(0, 4), ...(selectedId ? [selectedId] : [])])].flatMap((id) => {
			const scenario = byId.get(id);
			return scenario ? [scenario] : [];
		}),
	);
	const others = $derived(
		groupScenariosByCategory(scenarios.filter((scenario) => !chips.some((chip) => chip.id === scenario.id))),
	);
</script>

<fieldset>
	<legend class="form-label">Scenario</legend>
	<p class="mb-2 text-xs text-ink-subtle">What this comparison tests. It decides which models are suggested; General covers every task.</p>
	<div class="flex flex-wrap items-center gap-2">
		<button type="button" class="chip" aria-pressed={selectedId === null} {disabled} onclick={() => onselect(null)}>
			General
		</button>
		{#each chips as scenario (scenario.id)}
			<button
				type="button"
				class="chip"
				aria-pressed={selectedId === scenario.id}
				{disabled}
				onclick={() => onselect(scenario.id)}
			>
				{scenario.title}
			</button>
		{/each}
		{#if others.length > 0}
			<div class="w-full sm:w-64">
				<select
					class="form-select min-h-11"
					aria-label="Other scenario"
					{disabled}
					value=""
					onchange={(event) => {
						const id = event.currentTarget.value;
						event.currentTarget.value = "";
						if (id) onselect(id);
					}}
				>
					<option value="">Other scenario…</option>
					{#each others as group (group.category)}
						<optgroup label={group.category}>
							{#each group.scenarios as scenario (scenario.id)}
								{@const supported = canQuickCompareScenario(scenario.id)}
								<option value={scenario.id} disabled={!supported}>
									{scenario.title}{supported ? "" : " (can't be run yet)"}
								</option>
							{/each}
						</optgroup>
					{/each}
				</select>
			</div>
		{/if}
	</div>
</fieldset>
