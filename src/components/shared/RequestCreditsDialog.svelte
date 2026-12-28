<script lang="ts">
	/** A member asks organization admins for more credits. Moves itself to the page body, so it works inside any form or paragraph. */
	import { billingRequest } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { refreshCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { CREDIT_REQUEST_TEXT_MAX, type CreditRequestScope } from "../../lib/features/billing/workflows/accounts/credit-limit-view";

	interface Props {
		orgId: string;
		scope: CreditRequestScope;
		projectId?: string | null;
		projectName?: string;
		/** Credits that would be enough for what they were doing. */
		suggested?: number;
		onclose: () => void;
	}

	let { orgId, scope, projectId = null, projectName, suggested, onclose }: Props = $props();

	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	let amount = $state<number | null>(suggested ?? null);
	let reason = $state("");
	let sending = $state(false);
	let error = $state<string | null>(null);

	const about = $derived(
		scope === "person"
			? "This raises your own limit until the end of the month."
			: scope === "project"
				? `This raises the limit of ${projectName ?? "this project"} until the end of the month.`
				: "This asks for more credits for your whole organization.",
	);

	function show(dialog: HTMLDialogElement) {
		document.body.append(dialog);
		dialog.showModal();
		return { destroy: () => dialog.remove() };
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (sending) return;
		if (amount === null || !Number.isInteger(amount) || amount < 1) {
			error = "Enter a whole number of credits, 1 or more.";
			return;
		}
		sending = true;
		error = null;
		try {
			await billingRequest(orgId, "/requests", "Could not send the request", { scope, projectId, amount, reason });
			await refreshCreditBalance();
			onclose();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not send the request";
			sending = false;
		}
	}
</script>

<dialog use:show class="dialog" aria-labelledby="{uid}-title" {onclose}>
	<form novalidate onsubmit={send}>
		<h2 id="{uid}-title" class="section-title">Request credits</h2>
		<p class="mt-1 text-sm text-ink-muted">{about} An organization admin decides, and you get a notice.</p>
		<div class="mt-4">
			<label class="form-label" for="{uid}-amount">How many more credits?</label>
			<input
				id="{uid}-amount"
				class="form-input mt-1"
				type="number"
				inputmode="numeric"
				min="1"
				step="1"
				disabled={sending}
				bind:value={amount}
				aria-invalid={error !== null}
				aria-describedby={error ? `${uid}-error` : undefined}
			/>
		</div>
		<div class="mt-3">
			<label class="form-label" for="{uid}-reason">What for? <span class="font-normal text-ink-subtle">Optional</span></label>
			<textarea id="{uid}-reason" class="form-input mt-1" rows="2" maxlength={CREDIT_REQUEST_TEXT_MAX} disabled={sending} bind:value={reason}></textarea>
		</div>
		{#if error}<p id="{uid}-error" class="text-error mt-2" role="alert">{error}</p>{/if}
		<div class="mt-5 flex justify-end gap-2">
			<button type="button" class="btn btn--secondary" disabled={sending} onclick={onclose}>Cancel</button>
			<button type="submit" class="btn btn--primary" aria-busy={sending} disabled={sending}>{sending ? "Sending…" : "Send request"}</button>
		</div>
	</form>
</dialog>
