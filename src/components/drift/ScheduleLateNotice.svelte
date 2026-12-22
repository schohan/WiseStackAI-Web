<script lang="ts">
	import type { DriftScheduleView } from "../../lib/drift-schedule";

	/** The scheduled drift run is late, so watches show old results. Show it when `scheduleOverdue`. */
	let { schedule }: { schedule: DriftScheduleView } = $props();
</script>

<p class="notice notice--warning px-4 py-3 text-sm" role="status">
	The {schedule.schedule} check is late{schedule.lastRunAt ? "" : ": it hasn't run since watching started"}. Nothing is being checked until it runs. Ask whoever runs this WiseStackAI installation to check its scheduler.
</p>
