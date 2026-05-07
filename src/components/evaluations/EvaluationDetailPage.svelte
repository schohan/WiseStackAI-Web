<script lang="ts">
	import EvaluationResultsDashboard from "./EvaluationResultsDashboard.svelte";

	interface Props {
		orgId: string;
		evaluationId: string;
	}

	let { orgId, evaluationId }: Props = $props();

	function goToList() {
		window.location.href = "/app/evaluations";
	}
</script>

<EvaluationResultsDashboard {orgId} {evaluationId} onback={goToList} />
