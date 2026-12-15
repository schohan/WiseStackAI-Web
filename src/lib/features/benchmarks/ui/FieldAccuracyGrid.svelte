<script lang="ts">
	import { fieldGridRows, type FieldGridModel } from "./field-accuracy";

	let { models }: { models: FieldGridModel[] } = $props();

	const rows = $derived(fieldGridRows(models));

	function percent(value: number | null): string {
		return value === null ? "—" : `${Math.round(value * 100)}%`;
	}

	function tone(value: number | null): string {
		if (value === null) return "text-slate-400";
		if (value >= 0.9) return "text-emerald-700 dark:text-emerald-300";
		if (value >= 0.7) return "text-amber-700 dark:text-amber-300";
		return "text-red-700 dark:text-red-300";
	}
</script>

{#if rows.length > 0 && models.length > 0}
	<section class="card overflow-hidden" aria-labelledby="field-accuracy-title">
		<div class="card-header">
			<h2 id="field-accuracy-title" class="text-base font-semibold text-slate-900 dark:text-white">Accuracy by field</h2>
			<p class="text-sm text-slate-600 dark:text-slate-300">
				Share of cases where each model got the field right, after normalizing money, dates and text. The best model for
				each field is marked.
			</p>
		</div>
		<div class="overflow-x-auto" role="region" aria-label="Accuracy by field and model" tabindex="0">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">Field</th>
						{#each models as model (model.modelId)}
							<th scope="col" class="text-right">{model.name}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.field)}
						<tr>
							<th scope="row" class="font-medium">{row.field}</th>
							{#each row.cells as cell (cell.modelId)}
								<td class="text-right tabular-nums {tone(cell.value)} {cell.best ? 'font-semibold' : ''}">
									{percent(cell.value)}
									{#if cell.best}<span class="sr-only"> (best)</span><span aria-hidden="true"> ★</span>{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}
