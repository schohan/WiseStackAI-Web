<script lang="ts">
	import RefundDialog from "./RefundDialog.svelte";

	interface CommerceEvent {
		id: string;
		kind: string;
		source: string;
		paymentStatus: string;
		creditsAdded: number;
		amountCents: number | null;
		currency: string | null;
		packId: string | null;
		planFrom: string | null;
		planTo: string | null;
		actorEmail: string | null;
		actorName: string | null;
		referenceId: string | null;
		note: string | null;
		createdAt: string;
		settledAt: string | null;
		refundedCents: number;
		creditsRemoved: number;
		dispute: "open" | "won" | "lost" | null;
	}

	interface Page {
		events: CommerceEvent[];
		total: number;
		limit: number;
		offset: number;
	}

	interface Props {
		orgId: string;
		refreshToken?: number;
		/** The balance or plan changed. */
		onchanged?: () => void;
	}

	let { orgId, refreshToken = 0, onchanged }: Props = $props();

	const PAGE_SIZE = 20;

	const KIND_LABEL: Record<string, string> = {
		credit_purchase: "Credit purchase",
		plan_change: "Plan change",
		admin_grant: "Admin grant",
		admin_adjustment: "Credits removed by admin",
		subscription_renewal: "Renewal",
		payment_failed: "Payment failed",
	};

	const STATUS_LABEL: Record<string, string> = {
		paid: "Paid",
		simulated: "Simulated",
		comped: "Comped",
		not_charged: "Not charged",
		pending: "Pending",
		failed: "Failed",
	};

	let refunding = $state<CommerceEvent | null>(null);

	function canRefund({ source, paymentStatus, amountCents, refundedCents, dispute }: CommerceEvent): boolean {
		return source === "stripe" && paymentStatus === "paid" && (amountCents ?? 0) > refundedCents && dispute !== "open" && dispute !== "lost";
	}

	let events = $state<CommerceEvent[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);

	function formatWhen(iso: string | null): string {
		if (!iso) return "—";
		try {
			return new Date(iso).toLocaleString(undefined, {
				dateStyle: "medium",
				timeStyle: "short",
			});
		} catch {
			return "—";
		}
	}

	function formatChange(credits: number): string {
		if (credits === 0) return "—";
		return `${credits > 0 ? "+" : "−"}${Math.abs(credits).toLocaleString()}`;
	}

	function formatMoney(cents: number | null, currency: string | null): string {
		if (cents == null) return "—";
		try {
			return new Intl.NumberFormat(undefined, {
				style: "currency",
				currency: (currency ?? "usd").toUpperCase(),
			}).format(cents / 100);
		} catch {
			return `${(cents / 100).toFixed(2)} ${currency ?? ""}`.trim();
		}
	}

	function planLabel(event: CommerceEvent): string {
		if (event.planFrom && event.planTo && event.planFrom !== event.planTo) {
			return `${event.planFrom} → ${event.planTo}`;
		}
		return event.planTo ?? event.planFrom ?? "—";
	}

	function actorLabel(event: CommerceEvent): string {
		if (event.actorName && event.actorEmail) return `${event.actorName} (${event.actorEmail})`;
		return event.actorName ?? event.actorEmail ?? (event.source === "stripe" ? "Stripe" : "—");
	}

	function statusClass(status: string): string {
		switch (status) {
			case "paid":
				return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300";
			case "simulated":
				return "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300";
			case "comped":
				return "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300";
			case "pending":
				return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300";
			case "failed":
				return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300";
			default:
				return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
		}
	}

	async function load(offset: number, append: boolean) {
		if (append) loadingMore = true;
		else {
			loading = true;
			error = null;
		}
		try {
			const params = new URLSearchParams({
				limit: String(PAGE_SIZE),
				offset: String(offset),
			});
			const res = await fetch(`/api/admin/billing/${orgId}/commerce-events?${params}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const page = (await res.json()) as Page;
			events = append ? [...events, ...page.events] : page.events;
			total = page.total;
		} catch (err) {
			if (!append) {
				events = [];
				total = 0;
			}
			error = err instanceof Error ? err.message : "Failed to load purchase history";
		} finally {
			loading = false;
			loadingMore = false;
		}
	}

	$effect(() => {
		const id = orgId;
		const token = refreshToken;
		void token;
		let cancelled = false;
		loading = true;
		error = null;
		void (async () => {
			try {
				const params = new URLSearchParams({
					limit: String(PAGE_SIZE),
					offset: "0",
				});
				const res = await fetch(`/api/admin/billing/${id}/commerce-events?${params}`, {
					credentials: "include",
				});
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as { error?: string };
					throw new Error(data.error ?? `HTTP ${res.status}`);
				}
				const page = (await res.json()) as Page;
				if (cancelled) return;
				events = page.events;
				total = page.total;
			} catch (err) {
				if (cancelled) return;
				events = [];
				total = 0;
				error = err instanceof Error ? err.message : "Failed to load purchase history";
			} finally {
				if (!cancelled) loading = false;
			}
		})();
		return () => {
			cancelled = true;
		};
	});
</script>

<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 p-4 space-y-3">
	<div class="flex flex-wrap items-start justify-between gap-2">
		<div>
			<h2 class="text-sm font-medium text-slate-700 dark:text-slate-300">Purchase history</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				Credit purchases, plan changes, admin adjustments, and payment outcomes.
				A pending or failed payment adds nothing.
			</p>
		</div>
		<button
			type="button"
			class="btn btn--secondary btn--sm"
			disabled={loading}
			onclick={() => load(0, false)}
		>
			Refresh
		</button>
	</div>

	{#if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading purchase history…</p>
	{:else if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if events.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No purchases or plan changes yet.</p>
	{:else}
		<div class="relative overflow-x-auto">
			<table class="min-w-full text-sm">
				<thead>
					<tr class="text-left text-xs font-medium text-slate-500 dark:text-slate-400">
						<th class="px-2 py-2">Date</th>
						<th class="px-2 py-2">Activity</th>
						<th class="px-2 py-2">Credits</th>
						<th class="px-2 py-2">Amount</th>
						<th class="px-2 py-2">Payment</th>
						<th class="px-2 py-2">Plan</th>
						<th class="px-2 py-2">By</th>
						<th class="px-2 py-2"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody>
					{#each events as event (event.id)}
						<tr class="border-t border-slate-200 dark:border-gray-700 align-top">
							<td class="px-2 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
								{formatWhen(event.createdAt)}
							</td>
							<td class="px-2 py-2 text-slate-900 dark:text-white">
								<div>{KIND_LABEL[event.kind] ?? event.kind}</div>
								{#if event.packId}
									<div class="text-xs text-slate-500">Pack {event.packId}</div>
								{/if}
								{#if event.note}
									<div class="text-xs text-slate-500">{event.note}</div>
								{/if}
							</td>
							<td class="px-2 py-2 text-slate-700 dark:text-slate-300">
								{formatChange(event.creditsAdded)}
							</td>
							<td class="px-2 py-2 text-slate-700 dark:text-slate-300">
								{formatMoney(event.amountCents, event.currency)}
							</td>
							<td class="px-2 py-2">
								<span class="inline-flex px-2 py-0.5 text-xs font-medium rounded {statusClass(event.paymentStatus)}">
									{STATUS_LABEL[event.paymentStatus] ?? event.paymentStatus}
								</span>
								{#if event.refundedCents > 0}
									<div class="mt-1 text-xs text-ink-muted">{formatMoney(event.refundedCents, event.currency)} refunded</div>
								{/if}
								{#if event.dispute}
									<div class="mt-1 text-xs text-ink-muted">Dispute {event.dispute}</div>
								{/if}
								{#if event.creditsRemoved > 0}
									<div class="mt-1 text-xs text-ink-muted">{event.creditsRemoved.toLocaleString()} credits taken back</div>
								{/if}
							</td>
							<td class="px-2 py-2 text-slate-700 dark:text-slate-300">{planLabel(event)}</td>
							<td class="px-2 py-2 text-slate-700 dark:text-slate-300">{actorLabel(event)}</td>
							<td class="px-2 py-2 text-right">
								{#if canRefund(event)}
									<button type="button" class="btn btn--secondary btn--sm" onclick={() => (refunding = event)}>Refund</button>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if events.length < total}
			<button aria-busy={loadingMore}
				type="button"
				class="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-50"
				disabled={loadingMore}
				onclick={() => load(events.length, true)}
			>
				{loadingMore ? "Loading…" : `Show more (${events.length} of ${total})`}
			</button>
		{/if}
	{/if}
</section>

{#if refunding}
	<RefundDialog
		{orgId}
		purchaseId={refunding.id}
		onclose={() => (refunding = null)}
		onrefunded={() => {
			refunding = null;
			void load(0, false);
			onchanged?.();
		}}
	/>
{/if}
