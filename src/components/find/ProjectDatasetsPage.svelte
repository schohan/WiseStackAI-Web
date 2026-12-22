<script lang="ts">
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import DatasetManager from "../datasets/DatasetManager.svelte";
	import type { ProjectHeading } from "../../lib/find/project-page-guard";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		projectId: string;
		initialCounts: ProjectTabCounts;
		heading: ProjectHeading;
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
		initialCounts,
		heading,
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
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={heading.name}
	projectDescription={heading.description}
	breadcrumbLabel="Datasets"
	chrome="overview"
>
	<ProjectTabs {projectId} {initialCounts} current="datasets" {showQuickCompare} {showBenchmarks} />
	<ProjectTabPanel>
		<DatasetManager {orgId} {projectId} {canCreate} {canEdit} {canDelete} {returnTo} {initialView} />
	</ProjectTabPanel>
</FindModelsProjectLayout>
