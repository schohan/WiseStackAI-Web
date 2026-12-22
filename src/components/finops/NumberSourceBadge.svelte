<script lang="ts">
	import type { NumberSource } from "../../lib/find/workload-defaults";

	let { source }: { source: NumberSource } = $props();

	const LOOK = {
		default: { label: "Starting number", tone: "badge--warning" },
		estimate: { label: "Estimate", tone: "badge--neutral" },
		measured: { label: "Measured", tone: "badge--success" },
		usage: { label: "From usage", tone: "badge--success" },
	} as const;
</script>

<span class="badge {LOOK[source].tone}">{LOOK[source].label}</span>
