<script lang="ts">
	/**
	 * This benchmark's decision record: who proposed, reviewed and approved which model, and the
	 * comments. Collapsed under the results; the project's whole history is on the Benchmarks page.
	 */
	import DecisionComments from "../../../../components/decisions/DecisionComments.svelte";
	import DecisionTimeline, { type TimelineEvent } from "../../../../components/decisions/DecisionTimeline.svelte";

	interface Props {
		orgId: string;
		benchmarkId: string;
		/** Changes when the decision does (submitted, reviewed, approved), to read it again. */
		version: string;
	}

	let { orgId, benchmarkId, version }: Props = $props();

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
		<DecisionComments {orgId} {benchmarkId} />
	</div>
</details>
