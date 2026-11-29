<script lang="ts">
	import { formatWorkspaceHomeDate } from "../../../find/workspace-home";

	interface Proposal {
		modelId: string;
		tier: string;
		status: "proposed" | "approved" | "rejected";
		proposedAt: string;
		reason?: string;
		reviewedAt?: string;
		reviewNote?: string;
	}

	interface Props {
		orgId: string;
		benchmarkId: string;
		proposal: Proposal;
		modelName: string;
		tierLabel: string;
		/** Called with the API response body after an approve/reject. */
		onreviewed: (result: Record<string, unknown>) => void;
	}

	let { orgId, benchmarkId, proposal, modelName, tierLabel, onreviewed }: Props = $props();

	let canReview = $state(false);
	let isProposer = $state(false);
	let note = $state("");
	let busy = $state<"approve" | "reject" | null>(null);
	let error = $state<string | null>(null);

	const reviewUrl = $derived(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/review-recommendation`);

	$effect(() => {
		if (proposal.status !== "proposed") return;
		const url = reviewUrl;
		void fetch(url)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { canReview?: boolean; isProposer?: boolean } | null) => {
				canReview = Boolean(data?.canReview);
				isProposer = Boolean(data?.isProposer);
			})
			.catch(() => {
				canReview = false;
			});
	});

	async function review(decision: "approve" | "reject") {
		if (busy) return;
		if (decision === "reject" && !note.trim()) {
			error = "Add a note explaining why you are rejecting this model.";
			return;
		}
		busy = decision;
		error = null;
		try {
			const res = await fetch(reviewUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ decision, note: note.trim() || undefined }),
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
			if (!res.ok) {
				throw new Error(typeof data.error === "string" ? data.error : "Failed to record review");
			}
			note = "";
			onreviewed(data);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to record review";
		} finally {
			busy = null;
		}
	}
</script>

{#if proposal.status === "proposed"}
	<section
		class="card border-amber-300 p-4 dark:border-amber-700"
		aria-labelledby="recommendation-approval-heading"
	>
		<div class="flex flex-wrap items-center gap-2">
			<span class="badge badge--warning">Awaiting approval</span>
			<h2 id="recommendation-approval-heading" class="text-base font-semibold wrap-anywhere">
				{modelName} <span class="font-normal text-slate-600 dark:text-slate-400">· {tierLabel}</span>
			</h2>
		</div>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Proposed {formatWorkspaceHomeDate(proposal.proposedAt)}. It becomes the monitoring baseline once approved.
		</p>
		{#if proposal.reason}
			<p class="mt-2 text-sm wrap-anywhere"><span class="font-medium">Reason:</span> {proposal.reason}</p>
		{/if}

		{#if canReview}
			<label class="mt-3 block text-sm font-medium">
				Review note <span class="font-normal text-slate-500">(required to reject)</span>
				<textarea class="form-input mt-1 w-full" rows="2" bind:value={note} disabled={busy !== null}></textarea>
			</label>
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn btn--primary" disabled={busy !== null} onclick={() => review("approve")}>
					{busy === "approve" ? "Approving…" : "Approve"}
				</button>
				<button type="button" class="btn btn--secondary" disabled={busy !== null} onclick={() => review("reject")}>
					{busy === "reject" ? "Rejecting…" : "Reject"}
				</button>
			</div>
		{:else if isProposer}
			<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
				You submitted this decision. Someone else with approval rights needs to approve it.
			</p>
		{:else}
			<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
				An admin needs to approve this decision.
			</p>
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
	</section>
{:else if proposal.status === "rejected"}
	<section class="card p-4" aria-labelledby="recommendation-rejected-heading">
		<div class="flex flex-wrap items-center gap-2">
			<span class="badge badge--neutral">Rejected</span>
			<h2 id="recommendation-rejected-heading" class="text-base font-semibold wrap-anywhere">
				{modelName} <span class="font-normal text-slate-600 dark:text-slate-400">· {tierLabel}</span>
			</h2>
		</div>
		{#if proposal.reviewNote}
			<p class="mt-2 text-sm wrap-anywhere"><span class="font-medium">Reviewer note:</span> {proposal.reviewNote}</p>
		{/if}
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Select a model below to submit a new decision.</p>
	</section>
{/if}
