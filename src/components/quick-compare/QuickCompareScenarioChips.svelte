<script lang="ts">
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";

	interface Props {
		scenarios: BenchmarkScenarioSummary[];
		/** Scenarios this project's Quick Compares used, newest first. Shown as chips after General. */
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
		[...new Set([...recentIds.slice(0, 4), ...(selectedId ? [selectedId] : [])])].flatMap((id) => {
			const scenario = byId.get(id);
			return scenario ? [scenario] : [];
		}),
	);
	const others = $derived(scenarios.filter((scenario) => !chips.some((chip) => chip.id === scenario.id)));

	function chipClass(active: boolean): string {
		return `rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-60 ${
			active
				? "border-primary bg-primary/10 text-primary font-medium"
				: "border-slate-200 text-slate-700 hover:border-slate-300 dark:border-gray-700 dark:text-slate-300"
		}`;
	}
</script>

<fieldset>
	<legend class="form-label">Scenario</legend>
	<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">
		What this comparison tests. It narrows the model list. General shows every task.
	</p>
	<div class="flex flex-wrap items-center gap-2">
		<button type="button" class={chipClass(selectedId === null)} aria-pressed={selectedId === null} {disabled} onclick={() => onselect(null)}>
			General
		</button>
		{#each chips as scenario (scenario.id)}
			<button
				type="button"
				class={chipClass(selectedId === scenario.id)}
				aria-pressed={selectedId === scenario.id}
				{disabled}
				onclick={() => onselect(scenario.id)}
			>
				{scenario.title}
			</button>
		{/each}
		{#if others.length > 0}
			<select
				class="form-input w-auto py-1 text-sm"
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
				{#each others as scenario (scenario.id)}
					<option value={scenario.id}>{scenario.title} · {scenario.category}</option>
				{/each}
			</select>
		{/if}
	</div>
</fieldset>
