<script lang="ts">
	import EvaluationResultsDashboard from "./EvaluationResultsDashboard.svelte";
	import { FIND_ROUTES, evaluationsHref } from "../../lib/find";

	interface Props {
		orgId: string;
		evaluationId: string;
		workspaceId?: string;
	}

	let { orgId, evaluationId, workspaceId: workspaceIdProp }: Props = $props();

	let workspaceId = $state(workspaceIdProp ?? "");

	$effect(() => {
		if (!workspaceId && typeof window !== "undefined") {
			const fromUrl = new URLSearchParams(window.location.search).get("workspaceId");
			if (fromUrl) workspaceId = fromUrl;
		}
	});

	function goToList() {
		window.location.href = workspaceId
			? evaluationsHref(workspaceId)
			: FIND_ROUTES.hubLibraryTab("evaluations");
	}
</script>

<EvaluationResultsDashboard {orgId} {evaluationId} {workspaceId} onback={goToList} />
