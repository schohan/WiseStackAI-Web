<script lang="ts">
	/** Adds, takes away or sets a tenant's credits. A reason is required and goes in the audit log. */
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import {
		adjustedBalance,
		CREDIT_ADJUSTMENT_REASON_MAX,
		creditAmountError,
		MAX_CREDIT_ADJUSTMENT,
		type CreditAdjustmentMode,
	} from "../../lib/features/billing/workflows/accounts/credit-adjustment";

	interface Props {
		open: boolean;
		orgId: string;
		orgName: string;
		balance: number;
		/** The tenant's auto top-off threshold, when auto top-off is on. */
		topOffThreshold?: number | null;
		onadjusted: () => void;
	}

	let { open = $bindable(), orgId, orgName, balance, topOffThreshold = null, onadjusted }: Props = $props();

	const MODES: { id: CreditAdjustmentMode; label: string; amountLabel: string; action: string }[] = [
		{ id: "add", label: "Add", amountLabel: "Credits to add", action: "Add credits" },
		{ id: "subtract", label: "Subtract", amountLabel: "Credits to subtract", action: "Subtract credits" },
		{ id: "set", label: "Set to", amountLabel: "New balance", action: "Set balance" },
	];

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let mode = $state<CreditAdjustmentMode>("add");
	let amount = $state<number | null>(null);
	let reason = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);
	/** The balance the server named when it refused a change; newer than the page's. */
	let latestBalance = $state<number | null>(null);

	const choice = $derived(MODES.find((item) => item.id === mode) ?? MODES[0]);
	const current = $derived(latestBalance ?? balance);
	const next = $derived(
		amount == null || creditAmountError(mode, amount) ? null : adjustedBalance(current, { mode, amount }),
	);
	const change = $derived(next == null ? 0 : next - current);

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			mode = "add";
			amount = null;
			reason = "";
			error = null;
			latestBalance = null;
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	function signed(value: number): string {
		return `${value > 0 ? "+" : "−"}${Math.abs(value).toLocaleString()}`;
	}

	function problem(): string | null {
		const amountError = creditAmountError(mode, amount);
		if (amountError) return amountError;
		if (next != null && next < 0 && change < 0) {
			return `Only ${Math.max(0, current).toLocaleString()} credits are left to subtract.`;
		}
		if (change === 0) return `The balance is already ${current.toLocaleString()} credits.`;
		if (!reason.trim()) return "Give a reason.";
		return null;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		error = problem();
		if (error) return;
		saving = true;
		try {
			const res = await fetch(`/api/admin/billing/${orgId}/credits`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ mode, amount, reason: reason.trim() }),
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string; balance?: number };
				if (typeof data.balance === "number") latestBalance = data.balance;
				throw new Error(data.error ?? "Could not change the credits");
			}
			open = false;
			onadjusted();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not change the credits";
		} finally {
			saving = false;
		}
	}
</script>

<dialog
	bind:this={dialog}
	class="dialog"
	aria-labelledby="{uid}-title"
	oncancel={(event) => {
		if (saving) event.preventDefault();
	}}
	onclose={() => {
		// The event arrives a little late: ignore it when the dialog was opened again meanwhile.
		if (!dialog?.open) open = false;
	}}
>
	<form class="space-y-4" novalidate onsubmit={submit}>
		<div>
			<h2 id="{uid}-title" class="section-title">Adjust credits</h2>
			<p class="mt-1 text-sm text-ink-muted">
				{orgName} has <span class="tabular-nums">{current.toLocaleString()}</span> credits.
			</p>
		</div>
		<SegmentedControl
			options={MODES}
			value={mode}
			label="How to change the credits"
			onChange={(id) => {
				mode = id;
				error = null;
			}}
		/>
		<div class="form-group">
			<label for="{uid}-amount" class="form-label">{choice.amountLabel}</label>
			<input
				id="{uid}-amount"
				type="number"
				inputmode="numeric"
				min={mode === "set" ? 0 : 1}
				max={MAX_CREDIT_ADJUSTMENT}
				step="1"
				bind:value={amount}
				class="form-input"
			/>
		</div>
		<div class="form-group">
			<label for="{uid}-reason" class="form-label">Reason</label>
			<textarea
				id="{uid}-reason"
				rows="2"
				maxlength={CREDIT_ADJUSTMENT_REASON_MAX}
				placeholder="Duplicate grant, invoice INV-0042"
				aria-describedby="{uid}-reason-hint"
				bind:value={reason}
				class="form-input"
			></textarea>
			<p id="{uid}-reason-hint" class="text-xs text-ink-muted">
				Saved in the audit log, which the tenant's admins can also read.
			</p>
		</div>
		{#if next != null && (next >= 0 || change > 0) && change !== 0}
			<p class="text-sm text-ink" aria-live="polite">
				New balance:
				<span class="tabular-nums">
					{current.toLocaleString()} → <strong>{next.toLocaleString()}</strong> ({signed(change)})
				</span>
			</p>
			{#if topOffThreshold != null && next <= topOffThreshold}
				<p class="notice notice--warning">
					This is at or below the tenant's auto top-off level of {topOffThreshold.toLocaleString()}. Their next paid
					run or sign-in can charge their card.
				</p>
			{/if}
		{/if}
		{#if error}
			<p class="text-error" role="alert">{error}</p>
		{/if}
		<div class="flex justify-end gap-2">
			<button type="button" class="btn btn--secondary" disabled={saving} onclick={() => (open = false)}>Cancel</button>
			<button type="submit" class="btn btn--primary" aria-busy={saving} disabled={saving}>{choice.action}</button>
		</div>
	</form>
</dialog>
