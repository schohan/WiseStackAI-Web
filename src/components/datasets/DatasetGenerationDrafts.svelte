<script lang="ts">
	import { untrack } from "svelte";

	const POLL_MS = 4000;
	const RUNNING = ["queued", "parsing", "generating"];

	let { orgId, projectId, refresh, onresume }: {
		orgId: string;
		/** Drafts started in this project. */
		projectId: string;
		refresh: number;
		onresume: (jobId: string) => void;
	} = $props();

	let jobs = $state<Array<{
		jobId: string;
		datasetName?: string;
		status: string;
	}>>([]);
	const STATUS: Record<string, string> = {
		queued: "Waiting to start",
		ready_for_review: "Ready to check. Not saved as a dataset yet.",
		failed: "Failed",
	};
	let jobsError = $state(false);
	let jobsRequest: AbortController | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	async function loadJobs() {
		jobsRequest?.abort();
		clearTimeout(timer);

		const request = new AbortController();
		jobsRequest = request;
		jobsError = false;
		try {
			const params = new URLSearchParams({ projectId });
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs?${params}`, {
				signal: request.signal,
			});
			if (!res.ok) throw new Error("Couldn't load generation jobs");
			const data = await res.json() as { jobs: typeof jobs };
			if (!request.signal.aborted) jobs = data.jobs;
		} catch {
			// A check that fails while a generation runs is tried again, with the last known state on screen.
			if (!request.signal.aborted) jobsError = !jobs.some((job) => RUNNING.includes(job.status));
		}
		if (!request.signal.aborted && jobs.some((job) => RUNNING.includes(job.status))) timer = setTimeout(() => void loadJobs(), POLL_MS);
	}

	$effect(() => {
		refresh;
		untrack(() => void loadJobs());
		return () => {
			clearTimeout(timer);
			jobsRequest?.abort();
		};
	});
</script>

{#if jobs.length > 0 || jobsError}
	<section class="card space-y-2 p-4" aria-label="Dataset generation">
		<h2 class="section-title">Dataset generation</h2>
		{#if jobsError}
			<p class="text-sm text-ink-muted">Couldn't load generation jobs.
				<button type="button" class="link" onclick={loadJobs}>Retry</button>
			</p>
		{/if}
		{#each jobs as job (job.jobId)}
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<p class="text-sm text-ink">{job.datasetName || "Generated dataset"}</p>
					<p class="text-sm text-ink-subtle" role="status">{STATUS[job.status] ?? "In progress"}</p>
				</div>
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => onresume(job.jobId)}>
					{job.status === "ready_for_review" ? "Check the questions" : job.status === "failed" ? "View failure" : "Check progress"}
				</button>
			</div>
		{/each}
	</section>
{/if}
