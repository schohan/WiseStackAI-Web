<script lang="ts">
	interface Props {
		status: string;
	}

	let { status }: Props = $props();

	const tone = $derived.by(() => {
		const s = status.toLowerCase();
		if (s === "completed(partial)") {
			return "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300";
		}
		if (["completed", "ready_for_review", "committed", "ok"].includes(s)) {
			return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
		}
		if (["running", "generating", "parsing", "queued"].includes(s)) {
			return "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300";
		}
		if (["failed", "error"].includes(s)) {
			return "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300";
		}
		if (["cancelled", "canceled"].includes(s)) {
			return "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300";
		}
		return "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
	});
</script>

<span class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium {tone}">
	{status}
</span>
