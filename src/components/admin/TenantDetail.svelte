<script lang="ts">
	import PurchaseHistoryPanel from "./PurchaseHistoryPanel.svelte";
	import CreditSpendReport from "../billing/CreditSpendReport.svelte";

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	const PLANS = ["free", "starter", "growth", "enterprise"] as const;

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

	interface OperationalFlagState {
		key: string;
		planDefault: boolean;
		override: boolean | null;
		effective: boolean;
	}

	interface OperationalNumberState {
		planOrPlatformDefault: number;
		override: number | null;
		effective: number;
	}

	interface OperationalStringState {
		planOrPlatformDefault: string;
		override: string | null;
		effective: string;
	}

	interface OrganizationOperationalView {
		auditLogRetention: {
			planDefault: number;
			override: number | null;
			effective: number;
		};
		featureFlags: OperationalFlagState[];
		apiRateLimitPerMinute: OperationalNumberState;
		maintenanceWindowCron: OperationalStringState;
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
		operational?: OrganizationOperationalView;
	}

	function formatDate(iso: string | null | undefined): string {
		if (!iso) return "—";
		try {
			return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
		} catch {
			return "—";
		}
	}

	function flagLabel(key: string): string {
		return key.replace(/^enable/, "").replace(/([A-Z])/g, " $1").trim();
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
	let historyRefresh = $state(0);

	let opsEditOpen = $state(false);
	let opsSaving = $state(false);
	let opsError = $state<string | null>(null);
	let retentionMode = $state<"default" | "override">("default");
	let retentionWeeks = $state(1);
	let rateMode = $state<"default" | "override">("default");
	let rateLimit = $state(60);
	let maintenanceMode = $state<"default" | "override">("default");
	let maintenanceCron = $state("");
	let flagEdits = $state<Record<string, boolean | null>>({});

	function syncOpsForm(ops: OrganizationOperationalView) {
		retentionMode = ops.auditLogRetention.override != null ? "override" : "default";
		retentionWeeks = ops.auditLogRetention.override ?? ops.auditLogRetention.planDefault;
		rateMode = ops.apiRateLimitPerMinute.override != null ? "override" : "default";
		rateLimit = ops.apiRateLimitPerMinute.override ?? ops.apiRateLimitPerMinute.planOrPlatformDefault;
		maintenanceMode = ops.maintenanceWindowCron.override != null ? "override" : "default";
		maintenanceCron =
			ops.maintenanceWindowCron.override ?? ops.maintenanceWindowCron.planOrPlatformDefault;
		const next: Record<string, boolean | null> = {};
		for (const f of ops.featureFlags) {
			next[f.key] = f.override;
		}
		flagEdits = next;
	}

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
				if (org.operational) syncOpsForm(org.operational);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load tenant";
		} finally {
			loading = false;
		}
	}

	async function createBillingAccount() {
		if (!org || actionLoading) return;
		actionLoading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/billing/${orgId}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ plan: org.plan }),
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to create billing account");
			}
			await fetchDetail();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to create billing account";
		} finally {
			actionLoading = false;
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
			if (editPlan !== org.plan || !org.billing) {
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
			historyRefresh += 1;
			await fetchDetail();
		} catch (err) {
			error = err instanceof Error ? err.message : "Update failed";
		} finally {
			actionLoading = false;
		}
	}

	async function saveOperational() {
		if (!org?.operational) return;
		opsSaving = true;
		opsError = null;
		try {
			const body: Record<string, unknown> = {
				auditLogRetentionWeeks:
					retentionMode === "override" ? Math.max(1, Math.floor(retentionWeeks)) : null,
				apiRateLimitPerMinute:
					rateMode === "override" ? Math.max(1, Math.floor(rateLimit)) : null,
				maintenanceWindowCron:
					maintenanceMode === "override" ? maintenanceCron : null,
			};

			const featureFlags: Record<string, boolean | null> = {};
			for (const f of org.operational.featureFlags) {
				const edited = flagEdits[f.key];
				const previous = f.override;
				if (edited !== previous) {
					featureFlags[f.key] = edited;
				}
			}
			if (Object.keys(featureFlags).length > 0) {
				body.featureFlags = featureFlags;
			}

			const res = await fetch(`/api/admin/organizations/${orgId}/operational`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to save operational settings");
			}
			opsEditOpen = false;
			await fetchDetail();
		} catch (err) {
			opsError = err instanceof Error ? err.message : "Save failed";
		} finally {
			opsSaving = false;
		}
	}

	function setFlagOverride(key: string, mode: "default" | "on" | "off") {
		flagEdits = {
			...flagEdits,
			[key]: mode === "default" ? null : mode === "on",
		};
	}

	function flagMode(key: string): "default" | "on" | "off" {
		const v = flagEdits[key];
		if (v === null || v === undefined) return "default";
		return v ? "on" : "off";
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
			historyRefresh += 1;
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
			{:else}
				<div class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-3">
					<h2 class="text-sm font-medium text-amber-900 dark:text-amber-100">Billing</h2>
					<p class="text-sm text-amber-800 dark:text-amber-200">
						No billing account exists for this organization, so the plan and credits cannot be configured.
						Create one from the current {org.plan} plan.
					</p>
					<button
						type="button"
						disabled={actionLoading}
						onclick={createBillingAccount}
						class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
					>
						{actionLoading ? "Creating…" : "Create billing account"}
					</button>
				</div>
			{/if}

			<CreditSpendReport {orgId} spendUrl={`/api/admin/billing/${orgId}/spend`} />

			<PurchaseHistoryPanel {orgId} refreshToken={historyRefresh} />

			{#if org.operational}
				<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 p-4 space-y-4">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 class="text-sm font-medium text-slate-700 dark:text-slate-300">Operational controls</h2>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
								Plan defaults apply unless overridden. Superadmin only.
							</p>
						</div>
						{#if !opsEditOpen}
							<button
								type="button"
								disabled={opsSaving}
								onclick={() => {
									if (org?.operational) syncOpsForm(org.operational);
									opsEditOpen = true;
									opsError = null;
								}}
								class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50"
							>
								Edit
							</button>
						{/if}
					</div>

					{#if opsError}
						<p class="text-sm text-red-600 dark:text-red-400">{opsError}</p>
					{/if}

					{#if opsEditOpen}
						<div class="space-y-4">
							<div class="grid gap-3 sm:grid-cols-2">
								<div>
									<label for="ops-retention-mode" class="block text-xs font-medium text-slate-500 dark:text-slate-400">
										Audit log retention
									</label>
									<select
										id="ops-retention-mode"
										bind:value={retentionMode}
										class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
									>
										<option value="default">Plan default ({org.operational.auditLogRetention.planDefault} weeks)</option>
										<option value="override">Override</option>
									</select>
									{#if retentionMode === "override"}
										<input
											type="number"
											min="1"
											bind:value={retentionWeeks}
											class="mt-2 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
											aria-label="Retention weeks override"
										/>
									{/if}
								</div>
								<div>
									<label for="ops-rate-mode" class="block text-xs font-medium text-slate-500 dark:text-slate-400">
										API rate limit / minute
									</label>
									<select
										id="ops-rate-mode"
										bind:value={rateMode}
										class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
									>
										<option value="default">
											Default ({org.operational.apiRateLimitPerMinute.planOrPlatformDefault})
										</option>
										<option value="override">Override</option>
									</select>
									{#if rateMode === "override"}
										<input
											type="number"
											min="1"
											bind:value={rateLimit}
											class="mt-2 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
											aria-label="Rate limit override"
										/>
									{/if}
								</div>
								<div class="sm:col-span-2">
									<label for="ops-maint-mode" class="block text-xs font-medium text-slate-500 dark:text-slate-400">
										Maintenance window (cron)
									</label>
									<select
										id="ops-maint-mode"
										bind:value={maintenanceMode}
										class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
									>
										<option value="default">
											Default ({org.operational.maintenanceWindowCron.planOrPlatformDefault || "none"})
										</option>
										<option value="override">Override</option>
									</select>
									{#if maintenanceMode === "override"}
										<input
											type="text"
											placeholder="e.g. 0 2 * * 0"
											bind:value={maintenanceCron}
											class="mt-2 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono"
											aria-label="Maintenance cron override"
										/>
									{/if}
								</div>
							</div>

							<div>
								<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Feature flags</h3>
								<div class="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-gray-700 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
									{#each org.operational.featureFlags as flag}
										{@const mode = flagMode(flag.key)}
										{@const previewOn = mode === "on" || (mode === "default" && flag.planDefault)}
										<div class="flex flex-wrap items-center gap-3 px-3 py-2.5">
											<div class="min-w-0 flex-1">
												<p class="text-sm font-medium text-slate-900 dark:text-white">{flagLabel(flag.key)}</p>
												<p class="text-xs text-slate-500 dark:text-slate-400">
													Plan default:
													<span class={flag.planDefault ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500"}>
														{flag.planDefault ? "on" : "off"}
													</span>
												</p>
											</div>
											<span
												class:list={[
													"inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold",
													previewOn
														? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
														: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
												]}
											>
												{previewOn ? "On" : "Off"}
											</span>
											<select
												value={mode}
												onchange={(e) =>
													setFlagOverride(
														flag.key,
														(e.currentTarget as HTMLSelectElement).value as "default" | "on" | "off",
													)}
												class:list={[
													"shrink-0 rounded-md border px-2 py-1.5 text-xs font-medium",
													mode === "default"
														? "border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-slate-700 dark:text-slate-200"
														: mode === "on"
															? "border-emerald-400 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
															: "border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200",
												]}
											>
												<option value="default">Plan default</option>
												<option value="on">Force on</option>
												<option value="off">Force off</option>
											</select>
										</div>
									{/each}
								</div>
							</div>

							<div class="flex gap-2">
								<button
									type="button"
									disabled={opsSaving}
									onclick={saveOperational}
									class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
								>
									{opsSaving ? "Saving…" : "Save operational"}
								</button>
								<button
									type="button"
									disabled={opsSaving}
									onclick={() => {
										opsEditOpen = false;
										opsError = null;
										if (org?.operational) syncOpsForm(org.operational);
									}}
									class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-700"
								>
									Cancel
								</button>
							</div>
						</div>
					{:else}
						<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
							<div>
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Audit log retention</dt>
								<dd class="mt-0.5 text-slate-900 dark:text-white">
									{org.operational.auditLogRetention.effective} weeks
									{#if org.operational.auditLogRetention.override != null}
										<span class="text-xs text-amber-700 dark:text-amber-300">(override)</span>
									{:else}
										<span class="text-xs text-slate-500">(plan default)</span>
									{/if}
								</dd>
							</div>
							<div>
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">API rate limit / minute</dt>
								<dd class="mt-0.5 text-slate-900 dark:text-white">
									{org.operational.apiRateLimitPerMinute.effective}
									{#if org.operational.apiRateLimitPerMinute.override != null}
										<span class="text-xs text-amber-700 dark:text-amber-300">(override)</span>
									{/if}
								</dd>
							</div>
							<div class="sm:col-span-2">
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Maintenance window</dt>
								<dd class="mt-0.5 text-slate-900 dark:text-white font-mono text-xs">
									{org.operational.maintenanceWindowCron.effective || "—"}
									{#if org.operational.maintenanceWindowCron.override != null}
										<span class="text-xs text-amber-700 dark:text-amber-300 font-sans">(override)</span>
									{/if}
								</dd>
							</div>
						</dl>
						<div>
							<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
								<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Feature flags</dt>
								<div class="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
									<span class="inline-flex items-center gap-1">
										<span class="h-2 w-2 rounded-full bg-emerald-500"></span> On
									</span>
									<span class="inline-flex items-center gap-1">
										<span class="h-2 w-2 rounded-full bg-slate-400"></span> Off
									</span>
									<span class="inline-flex items-center gap-1">
										<span class="h-2 w-2 rounded-sm border border-amber-500 bg-amber-100 dark:bg-amber-900/50"></span> Override
									</span>
								</div>
							</div>
							<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
								{#each org.operational.featureFlags as flag}
									<div
										class:list={[
											"flex items-center justify-between gap-2 rounded-md border px-3 py-2",
											flag.effective
												? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/30"
												: "border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900/60",
											flag.override != null
												? "ring-1 ring-amber-400/70 dark:ring-amber-500/50"
												: "",
										]}
									>
										<div class="min-w-0">
											<p
												class:list={[
													"truncate text-sm font-medium",
													flag.effective
														? "text-emerald-900 dark:text-emerald-100"
														: "text-slate-600 dark:text-slate-300",
												]}
											>
												{flagLabel(flag.key)}
											</p>
											{#if flag.override != null}
												<p class="text-[11px] font-medium text-amber-700 dark:text-amber-300">
													Override · plan was {flag.planDefault ? "on" : "off"}
												</p>
											{:else}
												<p class="text-[11px] text-slate-500 dark:text-slate-400">Plan default</p>
											{/if}
										</div>
										<span
											class:list={[
												"inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide",
												flag.effective
													? "bg-emerald-600 text-white dark:bg-emerald-500"
													: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
											]}
										>
											{flag.effective ? "On" : "Off"}
										</span>
									</div>
								{/each}
							</div>
						</div>
					{/if}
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
