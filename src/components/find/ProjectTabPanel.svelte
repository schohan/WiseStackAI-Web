<script lang="ts">
	import type { Snippet } from "svelte";
	import { PROJECT_TAB_PANEL_CLASS } from "../../lib/find/project-tab-layout";

	interface Props {
		children: Snippet;
		class?: string;
	}

	let { children, class: className = "" }: Props = $props();
</script>

<div class="{PROJECT_TAB_PANEL_CLASS} {className}">
	{@render children()}
</div>
