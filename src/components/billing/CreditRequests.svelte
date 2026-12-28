<script lang="ts">
	/** Requests for credits, on Settings → Credit limits: approve, decline or mark as done. */
	import { billingRequest, BILLING_PAGE } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { CREDIT_REQUEST_TEXT_MAX } from "../../lib/features/billing/workflows/accounts/credit-limit-view";
	import type { CreditLimitsOverview } from "../../lib/features/billing/workflows/accounts/credit-limit-settings";

	interface Props {
		orgId: string;
		data: CreditLimitsOverview;
		ondecided: (data: CreditLimitsOverview, message: string) => void;
	}

	let { orgId, data, ondecided }: Props = $props();

	type Request = CreditLimitsOverview["requests"][number];
	type Decision = "approve" | "decline" | "done";

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let current = $state<Request | null>(null);
	let decision = $state<Decision>("approve");
	let amount = $state<number | null>(null);
	let note = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);

	const TITLES = { approve: "Approve more credits", decline: "Decline this request", done: "Mark as done" } as const;
	const ACTIONS = { approve: "Approve", decline: "Decline", done: "Mark as done" } as const;

	const count = (value: number) => value.toLocaleString();
	const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

	function ask(request: Request, next: Decision) {
		current = request;
		decision = next;
		amount = request.amount;
		note = "";
		error = null;
		dialog?.showModal();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!current || saving) return;
		if (decision === "approve" && (amount === null || !Number.isInteger(amount) || amount < 1)) {
			error = "Enter a whole number of credits, 1 or more.";
			return;
		}
		saving = true;
		error = null;
		try {
			const next = await billingRequest<CreditLimitsOverview>(orgId, `/requests/${current.id}`, "Could not save the answer", {
				decision,
				note,
				...(decision === "approve" ? { credits: amount } : {}),
			});
			dialog?.close();
			ondecided(next, `${{ approve: "Approved", decline: "Declined", done: "Marked as done" }[decision]}. ${current.requestedBy} was told.`);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the answer";
		} finally {
			saving = false;
		}
	}
</script>

<ul class="divide-y divide-line">
	{#each data.requests as request (request.id)}
		<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
			<div class="min-w-0 flex-1 basis-60">
				<p class="text-sm font-medium text-ink wrap-anywhere">{request.requestedBy} asks for {count(request.amount)} credits</p>
				<p class="text-xs text-ink-muted wrap-anywhere">
					{request.scope === "person" ? "Their own limit" : request.scope === "project" ? `Limit of ${request.projectName}` : "The organization's balance"}
					· {day(request.createdAt)}
				</p>
				{#if request.reason}<p class="mt-1 text-sm text-ink-muted wrap-anywhere">“{request.reason}”</p>{/if}
			</div>
			<div class="flex shrink-0 flex-wrap gap-2">
				<button type="button" class="btn btn--ghost btn--sm" onclick={() => ask(request, "decline")}>Decline<span class="sr-only"> the request from {request.requestedBy}</span></button>
				{#if request.scope === "balance"}
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => ask(request, "done")}>Mark as done<span class="sr-only">, the request from {request.requestedBy}</span></button>
					<a class="btn btn--primary btn--sm" href="{BILLING_PAGE}#buy-credits">Buy credits</a>
				{:else}
					<button type="button" class="btn btn--primary btn--sm" onclick={() => ask(request, "approve")}>Approve<span class="sr-only"> the request from {request.requestedBy}</span></button>
				{/if}
			</div>
		</li>
	{:else}
		<li class="text-sm text-ink-muted">No open requests.</li>
	{/each}
</ul>

<dialog bind:this={dialog} class="dialog" aria-labelledby="{uid}-title">
	<form novalidate onsubmit={save}>
		<h2 id="{uid}-title" class="section-title">{TITLES[decision]}</h2>
		<p class="mt-1 text-sm text-ink-muted wrap-anywhere">
			{#if decision === "approve"}
				Raises {current?.scope === "project" ? `the limit of ${current.projectName}` : `the limit of ${current?.requestedBy}`} until the end of this month.
			{:else}
				{current?.requestedBy} asked for {count(current?.amount ?? 0)} credits and will be told.
			{/if}
		</p>
		{#if decision === "approve"}
			<div class="mt-4">
				<label class="form-label" for="{uid}-amount">Credits to add this month</label>
				<input id="{uid}-amount" class="form-input mt-1" type="number" inputmode="numeric" min="1" step="1" disabled={saving} bind:value={amount} />
			</div>
			{#if amount !== null && amount > data.balance}
				<p class="notice notice--warning mt-3" role="status">
					Your organization has {count(Math.max(0, data.balance))} credits, so not all of this can be used until you <a class="link" href="{BILLING_PAGE}#buy-credits">buy more</a>.
				</p>
			{/if}
		{/if}
		<div class="mt-3">
			<label class="form-label" for="{uid}-note">Note to them <span class="font-normal text-ink-subtle">Optional</span></label>
			<textarea id="{uid}-note" class="form-input mt-1" rows="2" maxlength={CREDIT_REQUEST_TEXT_MAX} disabled={saving} bind:value={note}></textarea>
		</div>
		{#if error}<p class="text-error mt-2" role="alert">{error}</p>{/if}
		<div class="mt-5 flex justify-end gap-2">
			<button type="button" class="btn btn--secondary" disabled={saving} onclick={() => dialog?.close()}>Cancel</button>
			<button type="submit" class="btn {decision === 'decline' ? 'btn--danger' : 'btn--primary'}" aria-busy={saving} disabled={saving}>
				{saving ? "Saving…" : ACTIONS[decision]}
			</button>
		</div>
	</form>
</dialog>
