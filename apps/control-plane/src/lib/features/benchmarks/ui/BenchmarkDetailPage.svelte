<script lang="ts">
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { FIND_ROUTES, benchmarksHref } from "../../../find";

	interface Props {
		orgId: string;
		benchmarkId: string;
		workspaceId?: string;
		activeTeamId?: string;
	}

	let { orgId, benchmarkId, workspaceId: workspaceIdProp, activeTeamId }: Props = $props();

	let workspaceId = $state(workspaceIdProp ?? "");

	$effect(() => {
		if (!workspaceId && typeof window !== "undefined") {
			const fromUrl = new URLSearchParams(window.location.search).get("workspaceId");
			if (fromUrl) workspaceId = fromUrl;
		}
	});

	function goToList() {
		window.location.href = workspaceId
			? benchmarksHref(workspaceId)
			: FIND_ROUTES.hubWithFilter("all");
	}
</script>

<BenchmarkResultsDashboard {orgId} {benchmarkId} {workspaceId} {activeTeamId} onback={goToList} />
