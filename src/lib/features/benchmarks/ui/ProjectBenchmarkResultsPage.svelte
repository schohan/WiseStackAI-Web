<script lang="ts">
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import { fetchProject } from "../../../find/project-api";

	interface Props {
		orgId: string;
		projectId: string;
		benchmarkId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, projectId, benchmarkId, activeTeamId, activeTeamName }: Props = $props();

	let projectName = $state<string | undefined>(undefined);

	async function loadProjectName() {
		try {
			const { project } = await fetchProject(orgId, projectId);
			projectName = project.name;
		} catch {
			projectName = undefined;
		}
	}

	function goBack() {
		window.location.href = FIND_ROUTES.project(projectId);
	}

	$effect(() => {
		void loadProjectName();
	});

	function onProjectNameChange(name: string) {
		projectName = name;
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	{projectName}
	onProjectNameChange={onProjectNameChange}
>
	<BenchmarkResultsDashboard
		{orgId}
		{benchmarkId}
		{projectId}
		{activeTeamId}
		onback={goBack}
	/>
</FindModelsProjectLayout>
