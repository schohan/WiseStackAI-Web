<script lang="ts">
	import type { LogBucket, LogOutcome } from "../../../lib/modules/admin/log-search";
	import { OUTCOMES } from "./log-format";

	/** How many requests (or lines) over time, by how they ended. Choosing a bar narrows the time range to it. */
	let {
		buckets,
		bucketMs,
		noun,
		onZoom,
	}: {
		buckets: LogBucket[];
		bucketMs: number;
		noun: string;
		onZoom: (from: number, to: number) => void;
	} = $props();

	const KEYS: LogOutcome[] = ["ok", "warning", "error"];
	const DAY = 86_400_000;

	let active = $state<number | null>(null);
	const sum = (bucket: LogBucket) => bucket.ok + bucket.warning + bucket.error;
	const highest = $derived(Math.max(1, ...buckets.map(sum)));
	const shown = $derived(active === null ? null : (buckets[active] ?? null));

	function label(ms: number): string {
		const day = { month: "short", day: "numeric" } as const;
		const clock = { hour: "2-digit", minute: "2-digit" } as const;
		return new Date(ms).toLocaleString(undefined, bucketMs >= DAY ? day : { ...day, ...clock });
	}

	function describe(bucket: LogBucket): string {
		return `${label(bucket.start)}: ${sum(bucket)} ${noun}, ${bucket.warning} with warnings, ${bucket.error} with errors`;
	}
</script>

<div class="relative">
	<div class="flex gap-2">
		<span class="w-10 shrink-0 text-right text-xs tabular-nums text-ink-subtle">{highest.toLocaleString()}</span>
		<div
			class="flex h-24 min-w-0 flex-1 items-stretch border-y border-line"
			role="group"
			aria-label="{noun} over time"
			onpointerleave={() => (active = null)}
		>
			{#each buckets as bucket, index (bucket.start)}
				{@const total = sum(bucket)}
				<button
					type="button"
					class="group flex min-w-0 flex-1 flex-col justify-end px-px hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-600"
					disabled={total === 0}
					tabindex={total === 0 ? -1 : 0}
					aria-label="{describe(bucket)}. Show only this time"
					onpointerenter={() => (active = index)}
					onfocus={() => (active = index)}
					onblur={() => (active = null)}
					onclick={() => onZoom(bucket.start, bucket.start + bucketMs)}
				>
					{#if total > 0}
						<span class="mx-auto flex w-full max-w-6 flex-col-reverse gap-0.5" style:height="{Math.max(4, (total / highest) * 100)}%">
							{#each KEYS.filter((key) => bucket[key] > 0) as key, position (key)}
								<span
									class="min-h-0.5 {OUTCOMES[key].fill} {position === KEYS.filter((k) => bucket[k] > 0).length - 1
										? 'rounded-t'
										: ''}"
									style:flex="{bucket[key]} 1 0%"
								></span>
							{/each}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>
	<div class="mt-1 flex justify-between pl-12 text-xs text-ink-subtle">
		<span>{label(buckets[0]!.start)}</span>
		<span>{label(buckets.at(-1)!.start + bucketMs)}</span>
	</div>
	{#if shown && active !== null}
		<div
			class="pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-muted shadow-elevated"
			style:left="{((active + 0.5) / buckets.length) * 100}%"
			style:transform="translateX(-{(active / buckets.length) * 100}%)"
		>
			<p>{label(shown.start)}</p>
			{#each KEYS as key (key)}
				<p class="mt-0.5 flex items-center gap-1.5">
					<span class="h-0.5 w-3 rounded-full {OUTCOMES[key].fill}" aria-hidden="true"></span>
					<strong class="font-semibold tabular-nums text-ink">{shown[key].toLocaleString()}</strong>
					{OUTCOMES[key].label}
				</p>
			{/each}
		</div>
	{/if}
</div>
