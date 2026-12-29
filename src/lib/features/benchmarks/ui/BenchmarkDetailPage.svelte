<script lang="ts">
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { FIND_ROUTES } from "../../../find";

	interface Props {
		orgId: string;
		benchmarkId: string;
		projectId?: string;
		activeTeamId?: string;
	}

	let { orgId, benchmarkId, projectId: projectIdProp, activeTeamId }: Props = $props();

	let projectId = $state(projectIdProp ?? "");

	$effect(() => {
		if (!projectId && typeof window !== "undefined") {
			const fromUrl = new URLSearchParams(window.location.search).get("projectId");
			if (fromUrl) projectId = fromUrl;
		}
	});

	function goToList() {
		window.location.href = projectId
			? FIND_ROUTES.project(projectId)
			: FIND_ROUTES.hubWithFilter("all");
	}
</script>

<BenchmarkResultsDashboard {orgId} {benchmarkId} {projectId} {activeTeamId} onback={goToList} />
