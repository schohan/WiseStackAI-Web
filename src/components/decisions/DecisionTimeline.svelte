<script lang="ts" module>
	export interface TimelineEvent {
		type: string;
		timestamp: string;
		label: string;
		actorName?: string | null;
		note?: string;
	}
</script>

<script lang="ts">
	/** A decision's events, oldest first: proposed, reviewed, approved, replaced. */
	let { events }: { events: TimelineEvent[] } = $props();

	const timelineIcons: Record<string, string> = {
		created: "M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z",
		started: "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z",
		completed: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		recommendation_generated: "M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z",
		selection_made: "M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.562.562 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z",
		recommendation: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		decision: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		override: "M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0z",
		policy: "M9 12.75l2.25 2.25L15 9.75M12 3l7.5 3v5.25c0 4.5-3.15 8.7-7.5 9.75-4.35-1.05-7.5-5.25-7.5-9.75V6L12 3z",
		role: "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0z",
	};

	function formatDateTime(dateStr: string): string {
		return new Date(dateStr).toLocaleString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	}
</script>

<ol class="relative border-l-2 border-slate-200 dark:border-gray-700 ml-3">
	{#each events as event, i (i)}
		{@const icon = timelineIcons[event.type] ?? timelineIcons.created}
		<li class="ml-6 {i < events.length - 1 ? 'pb-6' : ''}">
			<span class="absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full bg-white dark:bg-gray-800 border-2 border-slate-300 dark:border-gray-600">
				<svg class="w-3 h-3 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={icon} />
				</svg>
			</span>
			<div>
				<p class="text-sm font-medium text-slate-900 dark:text-white">
					{event.label}{#if event.actorName}<span class="font-normal text-slate-600 dark:text-slate-300">{" "}by {event.actorName}</span>{/if}
				</p>
				<time class="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(event.timestamp)}</time>
				{#if event.note}
					<p class="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{event.note}</p>
				{/if}
			</div>
		</li>
	{/each}
</ol>
