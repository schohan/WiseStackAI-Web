<script lang="ts">
	import EvaluationWizard from "./EvaluationWizard.svelte";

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

	function goToList() {
		window.location.href = "/app/evaluations";
	}
</script>

<EvaluationWizard
	{orgId}
	{teams}
	canCreateDataset={canCreateDataset}
	oncomplete={goToList}
	oncancel={goToList}
/>
