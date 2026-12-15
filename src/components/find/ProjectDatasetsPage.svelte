<script lang="ts">
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectStageBar from "./ProjectStageBar.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import DatasetManager from "../datasets/DatasetManager.svelte";
	import { fetchProject } from "../../lib/find/project-api";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		canCreate: boolean;
		canEdit: boolean;
		canDelete: boolean;
		returnTo?: string | null;
		initialView?: "upload" | "samples" | null;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canCreate,
		canEdit,
		canDelete,
		returnTo = null,
		initialView = null,
	}: Props = $props();

	let projectName = $state<string>();

	$effect(() => {
		let cancelled = false;
		void fetchProject(orgId, projectId)
			.then(({ project }) => {
				if (!cancelled) projectName = project.name;
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	});
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	{projectName}
	breadcrumbLabel="Datasets"
>
	<ProjectStageBar {orgId} {projectId} current="datasets" {showQuickCompare} {showBenchmarks} />
	<ProjectTabPanel>
		<DatasetManager {orgId} {projectId} {canCreate} {canEdit} {canDelete} {returnTo} {initialView} embedded />
	</ProjectTabPanel>
</FindModelsProjectLayout>
