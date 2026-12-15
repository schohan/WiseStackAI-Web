<script lang="ts">
	import type { ProvenanceField } from "../../lib/features/model-registry/workflows/catalog/provenance";

	interface Props {
		fields: ProvenanceField[];
	}

	let { fields }: Props = $props();

	function fmtTime(value: string | null): string {
		if (!value) return "—";
		const parsed = new Date(value);
		if (Number.isNaN(parsed.getTime())) return "—";
		return parsed.toLocaleString();
	}
</script>

<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
	<table class="min-w-full text-sm">
		<thead class="bg-slate-50 dark:bg-gray-800/60">
			<tr>
				<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Field group</th>
				<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Source</th>
				<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Evidence</th>
				<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Fetched</th>
			</tr>
		</thead>
		<tbody class="divide-y divide-slate-200 dark:divide-gray-700 bg-white dark:bg-gray-900">
			{#each fields as field (field.group)}
				<tr>
					<th scope="row" class="px-3 py-2 text-left font-medium text-slate-800 dark:text-slate-100">
						{field.group}
					</th>
					<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{field.source}</td>
					<td class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300 break-all">{field.evidence}</td>
					<td class="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-400">{fmtTime(field.fetchedAt)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
