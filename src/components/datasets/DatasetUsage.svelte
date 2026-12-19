<script lang="ts">
	/** The benchmarks that use a dataset, and the version each one runs. */
	import { FIND_ROUTES } from "../../lib/find/routes";
	import type { DatasetUse } from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

	let { usage, projectId, currentVersion }: {
		usage: DatasetUse[];
		projectId?: string;
		currentVersion: number;
	} = $props();
</script>

<ul class="divide-y divide-line">
	{#each usage as use, i (use.id ?? i)}
		<li class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
			{#if use.id && projectId}
				<a class="link wrap-anywhere" href={FIND_ROUTES.projectBenchmarkDetail(projectId, use.id)}>{use.name}</a>
			{:else}
				<span class="wrap-anywhere">{use.name}</span>
			{/if}
			<span class="text-ink-muted">
				{use.pastOnly ? `Earlier runs used v${use.version}` : `Runs v${use.version}`}
			</span>
			{#if !use.id}<span class="badge badge--neutral">Deleted</span>{/if}
			{#if use.archived}<span class="badge badge--neutral">Archived</span>{/if}
			{#if !use.pastOnly && !use.archived && use.version < currentVersion}
				<span class="badge badge--info">v{currentVersion} is newer</span>
			{/if}
		</li>
	{/each}
</ul>
