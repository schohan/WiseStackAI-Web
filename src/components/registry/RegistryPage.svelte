<script lang="ts">
	import RegistryLayout from "./RegistryLayout.svelte";
	import RegistryBrowser from "./RegistryBrowser.svelte";

	interface Props {
		orgId: string;
		activeTeamId?: string;
	}

	let { orgId, activeTeamId }: Props = $props();
</script>

<RegistryLayout>
	<RegistryBrowser {orgId} {activeTeamId} embedded />
</RegistryLayout>
