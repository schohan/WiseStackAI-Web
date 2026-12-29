<script lang="ts">
	/**
	 * This dataset test's decision record: who proposed, reviewed and approved which model, and the
	 * comments. Collapsed under the results; the project's whole history is on the Model Comparison page.
	 */
	import DecisionComments from "../../../../components/decisions/DecisionComments.svelte";
	import DecisionTimeline, { type TimelineEvent } from "../../../../components/decisions/DecisionTimeline.svelte";

	interface Props {
		orgId: string;
		benchmarkId: string;
		/** Changes when the decision does (submitted, reviewed, approved), to read it again. */
		version: string;
		/** False while the review panel on the same page already shows the discussion. */
		showComments?: boolean;
	}

	let { orgId, benchmarkId, version, showComments = true }: Props = $props();

	let events = $state<TimelineEvent[]>([]);
	let error = $state<string | null>(null);

	async function load() {
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/decisions/${benchmarkId}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const detail = (await res.json()) as { timeline?: TimelineEvent[] };
			events = detail.timeline ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load the decision record";
		}
	}

	$effect(() => {
		version;
		void load();
	});
</script>

<details class="card p-4">
	<summary class="cursor-pointer text-base font-semibold text-slate-900 dark:text-white">Decision record</summary>
	<div class="mt-4 space-y-5">
		{#if error}
			<p role="alert" class="text-sm text-danger">
				{error}
				<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
			</p>
		{:else if events.length > 0}
			<DecisionTimeline {events} />
		{/if}
		{#if showComments}
			<DecisionComments {orgId} {benchmarkId} />
		{:else}
			<p class="text-sm text-slate-600 dark:text-slate-400">The discussion is in the review panel above.</p>
		{/if}
	</div>
</details>
