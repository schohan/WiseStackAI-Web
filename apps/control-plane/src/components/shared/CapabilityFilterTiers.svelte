<script lang="ts">
	import { REGISTRY_CAPABILITY_FILTER_TIERS } from "../../lib/features/model-registry/workflows/catalog/registry-capabilities";

	interface Props {
		selected: string[];
		onToggle: (filter: string) => void;
		/** Model counts per filter label (faceted browse). */
		counts?: Record<string, number>;
		/** Compact layout for dense filter panels (e.g. evaluation wizard). */
		compact?: boolean;
		loading?: boolean;
	}

	let { selected, onToggle, counts, compact = false, loading = false }: Props = $props();
</script>

<div class="space-y-3" role="group" aria-label="Filter by capability">
	{#each REGISTRY_CAPABILITY_FILTER_TIERS as tier (tier.id)}
		<div>
			<p
				class="{compact
					? 'text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5'
					: 'form-label mb-1.5'}"
			>
				{tier.label}
			</p>
			<div class="flex flex-wrap gap-1.5">
				{#each tier.filters as cap (cap)}
					{@const count = counts?.[cap]}
					<button
						type="button"
						class="badge cursor-pointer select-none transition-colors {selected.includes(cap)
							? 'badge--info'
							: count === 0
								? 'bg-slate-50 text-slate-400 dark:bg-gray-900 dark:text-slate-600 cursor-default'
								: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
						aria-pressed={selected.includes(cap)}
						disabled={(loading || count === 0) && !selected.includes(cap)}
						onclick={() => onToggle(cap)}
					>
						{cap}{#if counts && count != null}<span class="ml-1 tabular-nums opacity-80">({count})</span>{/if}
					</button>
				{/each}
			</div>
		</div>
	{/each}
</div>
