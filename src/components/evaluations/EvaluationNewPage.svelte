<script lang="ts">
	import EvaluationWizard from "./EvaluationWizard.svelte";
	import { FIND_ROUTES } from "../../lib/find";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		canCreateDataset?: boolean;
	}

	let { orgId, teams, canCreateDataset = false }: Props = $props();

	let showWizard = $state(false);

	$effect(() => {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		const presetId = params.get("presetId");
		if (presetId) {
			params.delete("presetId");
			const query = Object.fromEntries(params.entries());
			window.location.replace(FIND_ROUTES.evaluate(presetId, query));
			return;
		}
		showWizard = true;
	});

	function goToList() {
		window.location.href = "/app/evaluations";
	}
</script>

{#if showWizard}
	<EvaluationWizard
		{orgId}
		{teams}
		{canCreateDataset}
		oncomplete={goToList}
		oncancel={goToList}
	/>
{:else}
	<div class="max-w-5xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
		Redirecting to your scenario workspace…
	</div>
{/if}
