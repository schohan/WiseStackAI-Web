<script lang="ts">
	import type { Snippet } from "svelte";
	import { WORKSPACE_TAB_PANEL_CLASS } from "../../lib/find/workspace-tab-layout";

	interface Props {
		children: Snippet;
		class?: string;
	}

	let { children, class: className = "" }: Props = $props();
</script>

<div class="{WORKSPACE_TAB_PANEL_CLASS} {className}">
	{@render children()}
</div>
