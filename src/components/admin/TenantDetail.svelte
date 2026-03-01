<script lang="ts">
	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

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

	async function fetchDetail() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/organizations/${orgId}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			org = (await res.json()) as OrgDetail;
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
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{org.name}</h1>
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
				</div>
			{/if}
			<div class="pt-2">
				<button
					type="button"
					disabled={assumeLoading}
					onclick={assumeOrg}
					class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
				>
					{assumeLoading ? "Switching…" : "Assume this org"}
				</button>
			</div>
		</div>
	{/if}
</div>
