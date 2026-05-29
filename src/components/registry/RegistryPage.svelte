<script lang="ts">
	import RegistryLayout from "./RegistryLayout.svelte";
	import RegistryBrowser from "./RegistryBrowser.svelte";
	import ModelCollectionsManager from "../collections/ModelCollectionsManager.svelte";
	import { parseRegistryTab, type RegistryTab } from "../../lib/registry/routes";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		initialTab?: RegistryTab;
		initialCollectionId?: string;
	}

	let {
		orgId,
		activeTeamId,
		initialTab = "browse",
		initialCollectionId = "",
	}: Props = $props();

	let activeTab = $state<RegistryTab>(initialTab);

	function syncTabFromUrl() {
		if (typeof window === "undefined") return;
		activeTab = parseRegistryTab(window.location.search);
	}

	$effect(() => {
		syncTabFromUrl();
		if (typeof window === "undefined") return;
		const onPop = () => syncTabFromUrl();
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<RegistryLayout {activeTab}>
	{#if activeTab === "browse"}
		<RegistryBrowser {orgId} {activeTeamId} embedded />
	{:else}
		<ModelCollectionsManager
			{orgId}
			{activeTeamId}
			initialCollectionId={initialCollectionId}
			embedded
		/>
	{/if}
</RegistryLayout>
