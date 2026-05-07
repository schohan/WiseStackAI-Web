<script lang="ts">
	import EvaluationWizard from "./EvaluationWizard.svelte";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
	}

	let { orgId, teams }: Props = $props();

	function goToList() {
		window.location.href = "/app/evaluations";
	}
</script>

<EvaluationWizard
	{orgId}
	{teams}
	oncomplete={goToList}
	oncancel={goToList}
/>
