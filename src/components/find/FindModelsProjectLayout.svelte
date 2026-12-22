<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell, { type BreadcrumbItem } from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		projectName?: string;
		projectDescription?: string;
		breadcrumbLabel?: string;
		breadcrumbTrail?: BreadcrumbItem[];
		mobileBackLink?: Required<BreadcrumbItem>;
		hidePageHeader?: boolean;
		chrome?: "overview" | "nested";
		onProjectNameChange?: (name: string) => void;
		children: Snippet;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		projectName,
		projectDescription,
		breadcrumbLabel,
		breadcrumbTrail,
		mobileBackLink,
		hidePageHeader,
		chrome,
		onProjectNameChange,
		children,
	}: Props = $props();
</script>

<FindModelsShell
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={projectName}
	{projectDescription}
	{breadcrumbLabel}
	{breadcrumbTrail}
	{mobileBackLink}
	{hidePageHeader}
	{chrome}
	{onProjectNameChange}
	mode="project"
>
	{@render children()}
</FindModelsShell>
