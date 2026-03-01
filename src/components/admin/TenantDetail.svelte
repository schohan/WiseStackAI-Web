<script lang="ts">
	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	const PLANS = ["free", "team", "platform", "enterprise"] as const;

	interface BillingLimits {
		maxSeats?: number;
		maxEvaluationsPerMonth?: number;
		maxDatasetStorageMb?: number;
		maxProjectsPerTeam?: number;
	}

	interface BillingUsage {
		currentSeats?: number;
		evaluationsThisMonth?: number;
		datasetStorageUsedMb?: number;
	}

	interface BillingInfo {
		plan?: string;
		tier?: string;
		status?: string;
		creditBalance?: number;
		limits?: BillingLimits;
		usage?: BillingUsage;
		currentPeriodEndsAt?: string | null;
		trialEndsAt?: string | null;
		stripeCustomerId?: string | null;
		stripeSubscriptionId?: string | null;
	}

	interface OrgDetail {
		_id: string;
		name: string;
		slug: string;
		status: string;
		plan: string;
		createdAt: string;
		updatedAt: string;
		memberCount: number;
		teamCount: number;
		billing: BillingInfo | null;
	}

	function formatDate(iso: string | null | undefined): string {
		if (!iso) return "—";
		try {
			return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
		} catch {
			return "—";
		}
	}

	let org = $state<OrgDetail | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let assumeLoading = $state(false);
	let actionLoading = $state(false);
	let editOpen = $state(false);
	let editName = $state("");
	let editPlan = $state("");
	let suspendConfirmOpen = $state(false);
	let addCreditsOpen = $state(false);
	let creditsAmount = $state(100);
	let creditsNote = $state("");
	let creditsSubmitting = $state(false);
	let creditsError = $state<string | null>(null);

	async function fetchDetail() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/organizations/${orgId}`, { credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			org = (await res.json()) as OrgDetail;
			if (org) {
				editName = org.name;
				editPlan = org.plan;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load tenant";
		} finally {
			loading = false;
		}
	}

	async function assumeOrg() {
		assumeLoading = true;
		try {
			const res = await fetch("/api/superadmin/assume-org", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ organizationId: orgId }),
				credentials: "include",
			});
			if (!res.ok) throw new Error("Failed to assume org");
			window.location.href = "/app";
		} catch {
			assumeLoading = false;
		}
	}

	async function saveEdit() {
		if (!org) return;
		actionLoading = true;
		error = null;
		try {
			if (editName.trim() !== org.name) {
				const res = await fetch(`/api/admin/organizations/${orgId}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ name: editName.trim() }),
					credentials: "include",
				});
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as Record<string, string>;
					throw new Error(data.error ?? "Failed to update");
				}
			}
			if (editPlan !== org.plan && PLANS.includes(editPlan as (typeof PLANS)[number])) {
				const res = await fetch(`/api/admin/billing/${orgId}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ plan: editPlan }),
					credentials: "include",
				});
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as Record<string, string>;
					throw new Error(data.error ?? "Failed to update plan");
				}
			}
			editOpen = false;
			await fetchDetail();
		} catch (err) {
			error = err instanceof Error ? err.message : "Update failed";
		} finally {
			actionLoading = false;
		}
	}

	async function activateOrg() {
		actionLoading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/organizations/${orgId}/activate`, {
				method: "PUT",
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to activate");
			}
			await fetchDetail();
		} catch (err) {
			error = err instanceof Error ? err.message : "Activate failed";
		} finally {
			actionLoading = false;
		}
	}

	async function suspendOrg() {
		suspendConfirmOpen = false;
		actionLoading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/organizations/${orgId}/suspend`, {
				method: "PUT",
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to suspend");
			}
			await fetchDetail();
		} catch (err) {
			error = err instanceof Error ? err.message : "Suspend failed";
		} finally {
			actionLoading = false;
		}
	}

	async function submitAddCredits() {
		creditsError = null;
		if (creditsAmount < 1 || creditsAmount > 1000000) {
			creditsError = "Amount must be between 1 and 1,000,000";
			return;
		}
		creditsSubmitting = true;
		try {
			const res = await fetch(`/api/admin/billing/${orgId}/credits`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ amount: creditsAmount, note: creditsNote.trim() || undefined }),
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to add credits");
			}
			addCreditsOpen = false;
			creditsAmount = 100;
			creditsNote = "";
			await fetchDetail();
		} catch (err) {
			creditsError = err instanceof Error ? err.message : "Add credits failed";
		} finally {
			creditsSubmitting = false;
		}
	}

	$effect(() => {
		const _ = orgId;
		fetchDetail();
	});
</script>

<div class="space-y-4">
	<a
		href="/app/admin/tenants"
		class="inline-flex items-center text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
	>
		← Back to tenants
	</a>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
	{:else if org}
		<div class="max-w-2xl space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{org.name}</h1>
				<div class="flex flex-wrap items-center gap-2">
					{#if !editOpen}
						<button
							type="button"
							disabled={actionLoading}
							onclick={() => (editOpen = true)}
							class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50"
						>
							Edit
						</button>
					{/if}
					{#if org.status === "active"}
						<button
							type="button"
							disabled={actionLoading}
							onclick={() => (suspendConfirmOpen = true)}
							class="rounded-md border border-amber-300 dark:border-amber-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50"
						>
							Suspend
						</button>
					{:else}
						<button
							type="button"
							disabled={actionLoading}
							onclick={activateOrg}
							class="rounded-md border border-green-300 dark:border-green-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-950/30 disabled:opacity-50"
						>
							Activate
						</button>
					{/if}
				</div>
			</div>

			{#if editOpen}
				<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 p-4 space-y-3">
					<h2 class="text-sm font-medium text-slate-700 dark:text-slate-300">Edit tenant</h2>
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label for="edit-name" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Name</label>
							<input
								id="edit-name"
								type="text"
								bind:value={editName}
								class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
							/>
						</div>
						<div>
							<label for="edit-plan" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Plan</label>
							<select
								id="edit-plan"
								bind:value={editPlan}
								class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
							>
								{#each PLANS as p}
									<option value={p}>{p}</option>
								{/each}
							</select>
						</div>
					</div>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={actionLoading}
							onclick={saveEdit}
							class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
						>
							{actionLoading ? "Saving…" : "Save"}
						</button>
						<button
							type="button"
							disabled={actionLoading}
							onclick={() => (editOpen = false)}
							class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-700"
						>
							Cancel
						</button>
					</div>
				</div>
			{/if}

			<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Slug</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white font-mono">{org.slug}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Status</dt>
					<dd class="mt-0.5">
						<span
							class:list={[
								"inline-flex px-2 py-0.5 text-xs font-medium rounded",
								org.status === "active"
									? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
									: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
							]}
						>
							{org.status}
						</span>
					</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Plan</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.plan}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Members</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.memberCount}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Teams</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.teamCount}</dd>
				</div>
			</dl>
			{#if org.billing}
				<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 p-4 space-y-4">
					<h2 class="text-sm font-medium text-slate-700 dark:text-slate-300">Billing</h2>
					<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div>
							<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Billing status</dt>
							<dd class="mt-0.5">
								<span
									class:list={[
										"inline-flex px-2 py-0.5 text-xs font-medium rounded",
										org.billing.status === "active"
											? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
											: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
									]}
								>
									{org.billing.status ?? "—"}
								</span>
							</dd>
						</div>
						<div>
							<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Plan / tier</dt>
							<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.billing.plan ?? org.billing.tier ?? "—"}</dd>
						</div>
						{#if org.billing.creditBalance != null}
							<div>
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Credits</dt>
								<dd class="mt-0.5 text-sm text-slate-900 dark:text-slate-300">{org.billing.creditBalance}</dd>
							</div>
						{/if}
						{#if org.billing.currentPeriodEndsAt}
							<div>
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Current period ends</dt>
								<dd class="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{formatDate(org.billing.currentPeriodEndsAt)}</dd>
							</div>
						{/if}
						{#if org.billing.trialEndsAt}
							<div>
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Trial ends</dt>
								<dd class="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{formatDate(org.billing.trialEndsAt)}</dd>
							</div>
						{/if}
						{#if org.billing.stripeCustomerId || org.billing.stripeSubscriptionId}
							<div class="sm:col-span-2">
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Stripe</dt>
								<dd class="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
									{org.billing.stripeSubscriptionId ? "Subscription active" : org.billing.stripeCustomerId ? "Customer linked" : "—"}
								</dd>
							</div>
						{/if}
					</dl>
					{#if org.billing.limits && Object.keys(org.billing.limits).length > 0}
						<div>
							<dt class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Limits</dt>
							<dd class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm text-slate-700 dark:text-slate-300">
								{#if org.billing.limits.maxSeats != null}
									<span>Max seats: {org.billing.limits.maxSeats}</span>
								{/if}
								{#if org.billing.limits.maxEvaluationsPerMonth != null}
									<span>Evals/month: {org.billing.limits.maxEvaluationsPerMonth}</span>
								{/if}
								{#if org.billing.limits.maxDatasetStorageMb != null}
									<span>Storage: {org.billing.limits.maxDatasetStorageMb} MB</span>
								{/if}
								{#if org.billing.limits.maxProjectsPerTeam != null}
									<span>Projects/team: {org.billing.limits.maxProjectsPerTeam}</span>
								{/if}
							</dd>
						</div>
					{/if}
					{#if org.billing.usage && Object.keys(org.billing.usage).length > 0}
						<div>
							<dt class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Usage</dt>
							<dd class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm text-slate-700 dark:text-slate-300">
								{#if org.billing.usage.currentSeats != null}
									<span>Seats: {org.billing.usage.currentSeats}</span>
								{/if}
								{#if org.billing.usage.evaluationsThisMonth != null}
									<span>Evals this month: {org.billing.usage.evaluationsThisMonth}</span>
								{/if}
								{#if org.billing.usage.datasetStorageUsedMb != null}
									<span>Storage used: {org.billing.usage.datasetStorageUsedMb} MB</span>
								{/if}
							</dd>
						</div>
					{/if}
					<div class="pt-2 border-t border-slate-200 dark:border-gray-700">
						<button
							type="button"
							onclick={() => (addCreditsOpen = true)}
							class="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline"
						>
							Add credits
						</button>
					</div>
				</div>
			{/if}
			<div class="pt-2 flex flex-wrap gap-2">
				<button
					type="button"
					disabled={assumeLoading}
					onclick={assumeOrg}
					class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
				>
					{assumeLoading ? "Switching…" : "Assume this org"}
				</button>
			</div>

			{#if suspendConfirmOpen}
				<div
					class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
					role="dialog"
					aria-modal="true"
					aria-labelledby="suspend-title"
				>
					<div class="w-full max-w-sm rounded-lg bg-white dark:bg-gray-900 p-4 shadow-xl">
						<h2 id="suspend-title" class="text-lg font-semibold text-slate-900 dark:text-white">Suspend tenant?</h2>
						<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
							All users in this organization will lose access. You can activate the tenant again later.
						</p>
						<div class="mt-4 flex justify-end gap-2">
							<button
								type="button"
								onclick={() => (suspendConfirmOpen = false)}
								class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-700"
							>
								Cancel
							</button>
							<button
								type="button"
								onclick={suspendOrg}
								class="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700"
							>
								Suspend
							</button>
						</div>
					</div>
				</div>
			{/if}

			{#if addCreditsOpen}
				<div
					class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
					role="dialog"
					aria-modal="true"
					aria-labelledby="credits-title"
				>
					<div class="w-full max-w-sm rounded-lg bg-white dark:bg-gray-900 p-4 shadow-xl">
						<h2 id="credits-title" class="text-lg font-semibold text-slate-900 dark:text-white">Add credits</h2>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Grant evaluation credits for promotions or trials.</p>
						<div class="mt-4 space-y-3">
							<div>
								<label for="credits-amount" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Amount</label>
								<input
									id="credits-amount"
									type="number"
									min="1"
									max="1000000"
									bind:value={creditsAmount}
									class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
								/>
							</div>
							<div>
								<label for="credits-note" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Note (optional)</label>
								<input
									id="credits-note"
									type="text"
									placeholder="e.g. Trial extension, promotion"
									bind:value={creditsNote}
									class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
								/>
							</div>
							{#if creditsError}
								<p class="text-sm text-red-600 dark:text-red-400">{creditsError}</p>
							{/if}
						</div>
						<div class="mt-4 flex justify-end gap-2">
							<button
								type="button"
								disabled={creditsSubmitting}
								onclick={() => (addCreditsOpen = false)}
								class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-700 disabled:opacity-50"
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={creditsSubmitting}
								onclick={submitAddCredits}
								class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
							>
								{creditsSubmitting ? "Adding…" : "Add credits"}
							</button>
						</div>
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
