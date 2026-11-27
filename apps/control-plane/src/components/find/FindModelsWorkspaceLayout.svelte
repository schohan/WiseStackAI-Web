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
		mobileBackLink?: Required<BreadcrumbItem>;
		hidePageHeader?: boolean;
		chrome?: "overview" | "nested";
		onWorkspaceNameChange?: (name: string) => void;
		headerActions?: Snippet;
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
		mobileBackLink,
		hidePageHeader,
		chrome,
		onWorkspaceNameChange,
		headerActions,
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
	{mobileBackLink}
	{hidePageHeader}
	{chrome}
	{onWorkspaceNameChange}
	{headerActions}
	mode="workspace"
>
	{@render children()}
</FindModelsShell>
