<script lang="ts">
	/**
	 * Legacy client mount for /app/evaluations/new — server redirect in new.astro is preferred.
	 * Kept as a fallback if the page is hit without SSR redirect.
	 */
	import { onMount } from "svelte";
	import { FIND_ROUTES, evaluationsPickWorkspaceHref } from "../../lib/find";

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const workspaceId = params.get("presetId") ?? params.get("workspaceId");
		if (workspaceId) {
			params.delete("presetId");
			params.delete("workspaceId");
			const query = Object.fromEntries(params.entries());
			window.location.replace(FIND_ROUTES.evaluate(workspaceId, query));
			return;
		}
		window.location.replace(evaluationsPickWorkspaceHref());
	});
</script>

<div class="max-w-5xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
	Redirecting…
</div>
