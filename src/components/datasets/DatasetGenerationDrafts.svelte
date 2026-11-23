<script lang="ts">
	let { orgId, activeTeamId, evaluationId, refresh, onresume }: {
		orgId: string;
		activeTeamId?: string;
		evaluationId?: string;
		refresh: number;
		onresume: (jobId: string) => void;
	} = $props();

	let jobs = $state<Array<{
		jobId: string;
		datasetName?: string;
		datasetScope?: "org" | "team" | "evaluation";
		status: string;
	}>>([]);
	let jobsError = $state(false);
	let jobsRequest: AbortController | undefined;
	async function loadJobs() {
		jobsRequest?.abort();

		const request = new AbortController();
		jobsRequest = request;
		jobsError = false;
		try {
			const params = new URLSearchParams();
			if (evaluationId) params.set("evaluationId", evaluationId);
			if (activeTeamId) params.set("teamId", activeTeamId);
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs?${params}`, {
				signal: request.signal,
			});
			if (!res.ok) throw new Error("Could not load generation jobs");
			const data = await res.json() as { jobs: typeof jobs };
			if (!request.signal.aborted) jobs = data.jobs;
		} catch {
			if (!request.signal.aborted) jobsError = true;
		}
	}

	$effect(() => {
		refresh;
		jobs = [];
		void loadJobs();
		return () => jobsRequest?.abort();
	});
</script>

{#if jobs.length > 0 || jobsError}
	<section class="card space-y-2 p-4" aria-label="Dataset generation">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Dataset generation</h2>
		{#if jobsError}
			<p class="text-sm text-slate-600 dark:text-slate-300">Could not load generation jobs.
				<button type="button" class="text-primary underline" onclick={loadJobs}>Retry</button>
			</p>
		{/if}
		{#each jobs as job (job.jobId)}
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<p class="text-sm text-slate-700 dark:text-slate-200">{job.datasetName || "Generated dataset"}</p>
					{#if job.datasetScope}
						<p class="text-xs text-slate-500 dark:text-slate-400">
							{job.datasetScope === "org" ? "Organization" : job.datasetScope === "team" ? "Team" : "Evaluation"}
						</p>
					{/if}
				</div>
				<button type="button" class="btn btn--secondary text-sm" onclick={() => onresume(job.jobId)}>
					{job.status === "ready_for_review" ? "Review dataset" : job.status === "failed" ? "View failure" : "Check progress"}
				</button>
			</div>
		{/each}
	</section>
{/if}
