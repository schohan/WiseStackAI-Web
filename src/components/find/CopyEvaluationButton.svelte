<script lang="ts">
	import { copyEvaluation } from "../../lib/find/evaluation-api";
	import { FIND_ROUTES } from "../../lib/find/routes";

	let { orgId, workspaceId, evaluationId, runId }: {
		orgId: string;
		workspaceId: string;
		evaluationId: string;
		runId?: string;
	} = $props();

	let copying = $state(false);
	let error = $state("");

	async function copy() {
		if (copying) return;
		copying = true;
		error = "";
		try {
			const draft = await copyEvaluation(orgId, workspaceId, evaluationId, runId);
			window.location.href = FIND_ROUTES.workspaceEvaluationNew(workspaceId, { evaluationId: draft._id });
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not copy this evaluation";
			copying = false;
		}
	}
</script>

<div class="min-w-0">
	<button type="button" class="btn {runId ? 'btn--ghost -ml-2 px-2 sm:ml-0 sm:px-4' : 'btn--secondary'} text-sm" disabled={copying} onclick={copy}>
		{copying ? "Creating draft…" : "Copy to new evaluation"}
	</button>
	{#if error}<p role="alert" class="mt-1 max-w-xs break-words text-sm text-danger">{error}</p>{/if}
</div>
