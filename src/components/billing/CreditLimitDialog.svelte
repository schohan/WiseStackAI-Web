<script lang="ts" module>
	export interface LimitTarget {
		scope: "role" | "project" | "user";
		id: string;
		name: string;
		/** What applies now. */
		limit: number | null;
		/** Set here, rather than coming from a person's role. */
		set: boolean;
	}
</script>

<script lang="ts">
	/** Sets, changes or takes away one monthly credit limit. */
	import ChoiceCard from "../ui/ChoiceCard.svelte";
	import { billingRequest } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { refreshCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import type { CreditLimitsOverview } from "../../lib/features/billing/workflows/accounts/credit-limit-settings";

	interface Props {
		open: boolean;
		orgId: string;
		target: LimitTarget | null;
		onsaved: (data: CreditLimitsOverview, message: string) => void;
	}

	let { open = $bindable(), orgId, target, onsaved }: Props = $props();

	type Choice = "limit" | "none" | "role";

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let choice = $state<Choice>("limit");
	let amount = $state<number | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);

	const personal = $derived(target?.scope === "user");
	const EACH = {
		role: "Each person with this role can use this many credits a month.",
		project: "Everyone in the project together can use this many credits a month.",
		user: "They can use this many credits a month.",
	} as const;

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open && target) {
			amount = target.limit;
			error = null;
			choice = target.limit !== null || !target.set ? (personal && !target.set ? "role" : "limit") : "none";
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!target || saving) return;
		if (choice === "limit" && (amount === null || !Number.isInteger(amount) || amount < 1)) {
			error = "Enter a whole number of credits, 1 or more.";
			return;
		}
		saving = true;
		error = null;
		// Left out, the limit is taken away. Null means no limit whatever the role says.
		const monthlyCredits = choice === "limit" ? amount : choice === "none" && personal ? null : undefined;
		try {
			const data = await billingRequest<CreditLimitsOverview>(
				orgId,
				"/limits",
				"Could not save the limit",
				{ scope: target.scope, targetId: target.id, monthlyCredits },
				"PUT",
			);
			onsaved(data, `Saved the limit for ${target.name}.`);
			open = false;
			void refreshCreditBalance();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the limit";
		} finally {
			saving = false;
		}
	}
</script>

<dialog bind:this={dialog} class="dialog" aria-labelledby="{uid}-title" onclose={() => (open = false)}>
	<form novalidate onsubmit={save}>
		<h2 id="{uid}-title" class="section-title wrap-anywhere">Credit limit for {target?.name}</h2>
		<fieldset class="mt-4 space-y-2" disabled={saving}>
			<legend class="sr-only">Monthly limit</legend>
			{#if personal}
				<ChoiceCard name="{uid}-choice" title="What their role gives" checked={choice === "role"} onchange={() => (choice = "role")} />
			{/if}
			<ChoiceCard
				name="{uid}-choice"
				title="Set a limit"
				detail={target ? EACH[target.scope] : undefined}
				checked={choice === "limit"}
				onchange={() => (choice = "limit")}
			/>
			{#if choice === "limit"}
				<div class="pb-1 pl-8">
					<label class="form-label" for="{uid}-amount">Credits a month</label>
					<input
						id="{uid}-amount"
						class="form-input mt-1"
						type="number"
						inputmode="numeric"
						min="1"
						step="1"
						bind:value={amount}
						aria-invalid={error !== null}
						aria-describedby={error ? `${uid}-error` : undefined}
					/>
				</div>
			{/if}
			<ChoiceCard name="{uid}-choice" title="No limit" checked={choice === "none"} onchange={() => (choice = "none")} />
		</fieldset>
		{#if error}<p id="{uid}-error" class="text-error mt-2" role="alert">{error}</p>{/if}
		<div class="mt-5 flex justify-end gap-2">
			<button type="button" class="btn btn--secondary" disabled={saving} onclick={() => (open = false)}>Cancel</button>
			<button type="submit" class="btn btn--primary" aria-busy={saving} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
		</div>
	</form>
</dialog>
