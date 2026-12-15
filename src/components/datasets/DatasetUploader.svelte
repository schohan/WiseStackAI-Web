<script lang="ts">
	import type { ComponentProps } from "svelte";
	import DatasetIntakeShell from "./intake/DatasetIntakeShell.svelte";

	let props: ComponentProps<typeof DatasetIntakeShell> = $props();
</script>

<DatasetIntakeShell {...props} />
