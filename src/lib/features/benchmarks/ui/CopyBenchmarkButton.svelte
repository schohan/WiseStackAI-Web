<script lang="ts">
	import { copyBenchmark } from "./benchmark-api";
	import { FIND_ROUTES } from "../../../find/routes";

	let { orgId, projectId, benchmarkId, runId, menuItem = false }: {
		orgId: string;
		projectId: string;
		benchmarkId: string;
		runId?: string;
		/** Render as an item of a ⋯ menu (`.menu-item`). */
		menuItem?: boolean;
	} = $props();

	let copying = $state(false);
	let error = $state("");

	async function copy() {
		if (copying) return;
		copying = true;
		error = "";
		try {
			const draft = await copyBenchmark(orgId, projectId, benchmarkId, runId);
			window.location.href = FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: draft._id });
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not copy this benchmark";
			copying = false;
		}
	}
</script>

{#if menuItem}
	<button aria-busy={copying} type="button" class="menu-item" disabled={copying} onclick={copy}>
		{copying ? "Creating draft…" : "Copy to new benchmark"}
	</button>
	{#if error}<p role="alert" class="px-3 pb-2 text-xs text-danger">{error}</p>{/if}
{:else}
	<div class="min-w-0">
		<button aria-busy={copying} type="button" class="btn {runId ? 'btn--ghost -ml-2 px-2 sm:ml-0 sm:px-4' : 'btn--secondary'} text-sm" disabled={copying} onclick={copy}>
			{copying ? "Creating draft…" : "Copy to new benchmark"}
		</button>
		{#if error}<p role="alert" class="mt-1 max-w-xs break-words text-sm text-danger">{error}</p>{/if}
	</div>
{/if}
