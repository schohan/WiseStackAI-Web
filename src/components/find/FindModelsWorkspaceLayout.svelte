<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell, { type BreadcrumbItem } from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		workspaceName?: string;
		workspaceDescription?: string;
		breadcrumbLabel?: string;
		breadcrumbTrail?: BreadcrumbItem[];
		hidePageHeader?: boolean;
		onWorkspaceNameChange?: (name: string) => void;
		children: Snippet;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		workspaceName,
		workspaceDescription,
		breadcrumbLabel,
		breadcrumbTrail,
		hidePageHeader,
		onWorkspaceNameChange,
		children,
	}: Props = $props();
</script>

<FindModelsShell
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspaceName}
	{workspaceDescription}
	{breadcrumbLabel}
	{breadcrumbTrail}
	{hidePageHeader}
	{onWorkspaceNameChange}
	mode="workspace"
>
	{@render children()}
</FindModelsShell>
