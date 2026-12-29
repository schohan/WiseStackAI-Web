<script lang="ts">
	import { formatProjectHomeDate } from "../../../find/project-home";
	import type { Snippet } from "svelte";
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import DecisionComments from "../../../../components/decisions/DecisionComments.svelte";

	interface Proposal {
		modelId: string;
		tier: string;
		status: "proposed" | "approved" | "rejected" | "changes_requested" | "withdrawn";
		proposedAt: string;
		reason?: string;
		reviewedAt?: string;
		reviewNote?: string;
		/** Set when the model was picked without a benchmark. */
		withoutBenchmark?: { reason: string; quickCompareId: string };
	}

	interface Props {
		orgId: string;
		benchmarkId: string;
		proposal: Proposal;
		modelName: string;
		tierLabel: string;
		/** Called with the API response body after any review, resubmit or withdrawal. */
		onreviewed: (result: Record<string, unknown>) => void;
		/** Links the Quick Compare a no-benchmark decision rests on. */
		quickCompareHref?: string;
		/** What the decision rests on: must-haves, evidence, cost and risks. */
		summary?: Snippet;
	}

	let { orgId, benchmarkId, proposal, modelName, tierLabel, onreviewed, quickCompareHref, summary }: Props = $props();
	const panelId = $props.id();

	type Busy = "approve" | "reject" | "request_changes" | "resubmit" | "withdraw";
	let access = $state({ canReview: false, canFinalize: false, isProposer: false, canResubmit: false, canWithdraw: false });
	interface ReplacedApproval {
		benchmarkId: string;
		name: string;
		modelName: string;
		approvedAt: string | null;
		watched: boolean;
	}
	/** Current approvals for the same scenario in this project that approving would replace. */
	let replaces = $state<ReplacedApproval[]>([]);
	let note = $state("");
	let revised = $state("");
	let busy = $state<Busy | null>(null);
	let error = $state<string | null>(null);
	let withdrawOpen = $state(false);

	const reviewUrl = $derived(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/review-recommendation`);
	const proposerUrl = $derived(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/recommendation`);
	const open = $derived(proposal.status === "proposed" || proposal.status === "changes_requested");
	const currentReason = $derived(proposal.withoutBenchmark?.reason ?? proposal.reason ?? "");

	$effect(() => {
		if (!open) return;
		const url = reviewUrl;
		void fetch(url)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: (Partial<typeof access> & { replaces?: ReplacedApproval[] }) | null) => {
				replaces = Array.isArray(data?.replaces) ? data.replaces : [];
				access = {
					canReview: Boolean(data?.canReview),
					canFinalize: Boolean(data?.canFinalize),
					isProposer: Boolean(data?.isProposer),
					canResubmit: Boolean(data?.canResubmit),
					canWithdraw: Boolean(data?.canWithdraw),
				};
			})
			.catch(() => {
				access = { canReview: false, canFinalize: false, isProposer: false, canResubmit: false, canWithdraw: false };
			});
	});

	$effect(() => {
		if (proposal.status === "changes_requested") revised = currentReason;
	});

	async function send(kind: Busy, url: string, body: Record<string, unknown>) {
		if (busy) return;
		busy = kind;
		error = null;
		try {
			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "That didn't work. Try again.");
			note = "";
			onreviewed(data);
		} catch (err) {
			error = err instanceof Error ? err.message : "That didn't work. Try again.";
		} finally {
			busy = null;
		}
	}

	function review(decision: "approve" | "reject" | "request_changes") {
		if (decision !== "approve" && !note.trim()) {
			error = decision === "reject"
				? "Add a note explaining why you are rejecting this model."
				: "Add a note saying what should change.";
			return;
		}
		void send(decision, reviewUrl, { decision, note: note.trim() || undefined });
	}

	function resubmit() {
		if (!revised.trim()) {
			error = "Say what changed before resubmitting.";
			return;
		}
		void send("resubmit", proposerUrl, { action: "resubmit", reason: revised.trim() });
	}

	function withdraw() {
		withdrawOpen = false;
		void send("withdraw", proposerUrl, { action: "withdraw" });
	}
</script>

{#snippet heading(badge: string, badgeClass: string, id: string)}
	<div class="flex flex-wrap items-center gap-2">
		<span class="badge {badgeClass}">{badge}</span>
		<h2 {id} class="text-base font-semibold wrap-anywhere">
			{modelName} <span class="font-normal text-ink-muted">· {tierLabel}</span>
		</h2>
	</div>
{/snippet}

{#snippet evidence()}
	{#if proposal.withoutBenchmark}
		<p class="mt-3 whitespace-pre-wrap wrap-anywhere text-sm"><span class="font-medium">Reason:</span> {proposal.withoutBenchmark.reason}</p>
		{#if quickCompareHref}
			<p class="mt-1 text-sm"><a class="link" href={quickCompareHref}>See the comparison it was chosen in</a></p>
		{/if}
	{:else if proposal.reason}
		<p class="mt-3 text-sm wrap-anywhere"><span class="font-medium">Reason:</span> {proposal.reason}</p>
	{/if}
	{#if summary}<div class="mt-4">{@render summary()}</div>{/if}
{/snippet}

{#snippet withdrawButton()}
	{#if access.canWithdraw}
		<button aria-busy={busy === "withdraw"} type="button" class="btn btn--ghost text-sm" disabled={busy !== null} onclick={() => (withdrawOpen = true)}>
			{busy === "withdraw" ? "Withdrawing…" : "Withdraw"}
		</button>
	{/if}
{/snippet}

<ConfirmDialog bind:open={withdrawOpen} title="Withdraw this decision?" confirmLabel="Withdraw" onconfirm={withdraw}>
	Approvers will no longer see it as waiting. You can submit it again later.
</ConfirmDialog>

{#if proposal.status === "proposed"}
	<section class="card border-amber-300 p-4 sm:p-5 dark:border-amber-700" aria-labelledby="{panelId}-approval-heading">
		{@render heading("Awaiting approval", "badge--warning", `${panelId}-approval-heading`)}
		<p class="mt-1 text-sm text-ink-muted">
			Submitted {formatProjectHomeDate(proposal.proposedAt)}. Once approved, it is the model watched for changes.
		</p>
		{@render evidence()}
		{#if replaces.length > 0}
			<div class="mt-3 rounded-lg border border-line bg-surface-muted p-3 text-sm" role="note">
				<p class="font-medium">Approving this replaces the current approval for this scenario:</p>
				<ul class="mt-1 space-y-0.5">
					{#each replaces as previous (previous.benchmarkId)}
						<li class="wrap-anywhere">
							{previous.modelName}
							<span class="text-ink-muted">
								· {previous.name}{previous.approvedAt ? ` · approved ${formatProjectHomeDate(previous.approvedAt)}` : ""}
							</span>
						</li>
					{/each}
				</ul>
				{#if replaces.some((previous) => previous.watched)}
					<p class="mt-1 text-ink-muted">Its drift watch moves to this model.</p>
				{/if}
			</div>
		{/if}

		{#if access.canFinalize && !access.canReview}
			<p class="mt-3 text-sm text-ink-muted">Your organization doesn't require a separate approval, so you can finalize this yourself.</p>
			{#if !currentReason}
				<label class="mt-3 block text-sm font-medium">
					Why this model?
					<textarea class="form-input mt-1 w-full" rows="2" bind:value={note} disabled={busy !== null}></textarea>
				</label>
			{/if}
			<div class="mt-3 flex flex-wrap gap-2">
				<button aria-busy={busy === "approve"} type="button" class="btn btn--primary" disabled={busy !== null} onclick={() => review("approve")}>
					{busy === "approve" ? "Saving…" : "Finalize choice"}
				</button>
				{@render withdrawButton()}
			</div>
		{:else if access.canReview}
			<label class="mt-3 block text-sm font-medium">
				Review note <span class="font-normal text-ink-subtle">(required to reject or request changes)</span>
				<textarea class="form-input mt-1 w-full" rows="2" bind:value={note} disabled={busy !== null}></textarea>
			</label>
			<div class="mt-3 flex flex-wrap gap-2">
				<button aria-busy={busy === "approve"} type="button" class="btn btn--primary" disabled={busy !== null} onclick={() => review("approve")}>
					{busy === "approve" ? "Approving…" : "Approve"}
				</button>
				<button aria-busy={busy === "request_changes"} type="button" class="btn btn--secondary" disabled={busy !== null} onclick={() => review("request_changes")}>
					{busy === "request_changes" ? "Sending…" : "Request changes"}
				</button>
				<button aria-busy={busy === "reject"} type="button" class="btn btn--secondary" disabled={busy !== null} onclick={() => review("reject")}>
					{busy === "reject" ? "Rejecting…" : "Reject"}
				</button>
				{@render withdrawButton()}
			</div>
		{:else if access.isProposer}
			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				<p class="text-sm text-ink-muted">
					You submitted this decision. Someone else with approval rights needs to approve it.
				</p>
				{@render withdrawButton()}
			</div>
		{:else}
			<p class="mt-3 text-sm text-ink-muted">An approver needs to review this decision.</p>
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
		<DecisionComments {orgId} {benchmarkId} compact />
	</section>
{:else if proposal.status === "changes_requested"}
	<section class="card border-amber-300 p-4 sm:p-5 dark:border-amber-700" aria-labelledby="{panelId}-changes-heading">
		{@render heading("Changes requested", "badge--warning", `${panelId}-changes-heading`)}
		{#if proposal.reviewNote}
			<div class="mt-3 rounded-lg border border-line bg-surface-muted p-3 text-sm">
				<p class="font-medium">What the approver asked for</p>
				<p class="mt-1 whitespace-pre-wrap wrap-anywhere">{proposal.reviewNote}</p>
			</div>
		{/if}
		{#if access.canResubmit}
			{#if summary}<div class="mt-4">{@render summary()}</div>{/if}
			<label class="mt-3 block text-sm font-medium">
				Reason (updated)
				<textarea class="form-input mt-1 w-full" rows="3" bind:value={revised} disabled={busy !== null}></textarea>
			</label>
			<div class="mt-3 flex flex-wrap gap-2">
				<button aria-busy={busy === "resubmit"} type="button" class="btn btn--primary" disabled={busy !== null} onclick={resubmit}>
					{#if access.canFinalize}{busy === "resubmit" ? "Saving…" : "Save and finalize"}{:else}{busy === "resubmit" ? "Resubmitting…" : "Resubmit for approval"}{/if}
				</button>
				{@render withdrawButton()}
			</div>
		{:else}
			{@render evidence()}
			<p class="mt-3 text-sm text-ink-muted">Waiting for the person who submitted it to update it and send it again.</p>
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
		<DecisionComments {orgId} {benchmarkId} compact />
	</section>
{:else if proposal.status === "rejected" || proposal.status === "withdrawn"}
	<section class="card p-4" aria-labelledby="{panelId}-closed-heading">
		{@render heading(proposal.status === "rejected" ? "Rejected" : "Withdrawn", "badge--neutral", `${panelId}-closed-heading`)}
		{#if proposal.status === "rejected" && proposal.reviewNote}
			<p class="mt-2 text-sm wrap-anywhere"><span class="font-medium">Reviewer note:</span> {proposal.reviewNote}</p>
		{/if}
		<p class="mt-1 text-sm text-ink-muted">Choose a model from the results to submit a new decision.</p>
	</section>
{/if}
