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
		maxBenchmarksPerMonth?: number;
		maxDatasetStorageMb?: number;
	}

	interface BillingUsage {
		currentSeats?: number;
		benchmarksThisMonth?: number;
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
		label?: string;
		kind?: "plan" | "release";
		planDefault: boolean;
		platformMode?: "off" | "selected" | "all" | null;
		platformEnabled?: boolean;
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
		fileRetentionDays: number | null;
		auditLegalHold: { since: string; setBy: string; reason: string } | null;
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

	function flagLabel(flag: { key: string; label?: string }): string {
		if (flag.label) return flag.label;
		return flag.key.replace(/^enable/, "").replace(/([A-Z])/g, " $1").trim();
	}

	function platformSettingLabel(flag: OperationalFlagState): string {
		if (flag.kind === "release" || flag.platformMode) {
			if (flag.platformMode === "all") return "Platform: All tenants";
			if (flag.platformMode === "selected") return "Platform: Selected tenants";
			return "Platform: Off";
		}
		return `Plan default: ${flag.planDefault ? "on" : "off"}`;
	}

	function platformChoiceLabel(flag: OperationalFlagState): string {
		if (flag.kind === "release" || flag.platformMode) return "Use platform setting";
		return "Plan default";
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
	let fileRetentionMode = $state<"keep" | "days">("keep");
	let fileRetentionDays = $state(90);
	let legalHold = $state(false);
	let legalHoldReason = $state("");
	let rateMode = $state<"default" | "override">("default");
	let rateLimit = $state(60);
	let maintenanceMode = $state<"default" | "override">("default");
	let maintenanceCron = $state("");
	let flagEdits = $state<Record<string, boolean | null>>({});

	function syncOpsForm(ops: OrganizationOperationalView) {
		retentionMode = ops.auditLogRetention.override != null ? "override" : "default";
		retentionWeeks = ops.auditLogRetention.override ?? ops.auditLogRetention.planDefault;
		fileRetentionMode = ops.fileRetentionDays != null ? "days" : "keep";
		fileRetentionDays = ops.fileRetentionDays ?? 90;
		legalHold = ops.auditLegalHold != null;
		legalHoldReason = ops.auditLegalHold?.reason ?? "";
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
			error = "Could not assume this organization. Try again.";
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
				fileRetentionDays:
					fileRetentionMode === "days" ? Math.max(1, Math.floor(fileRetentionDays)) : null,
				apiRateLimitPerMinute:
					rateMode === "override" ? Math.max(1, Math.floor(rateLimit)) : null,
				maintenanceWindowCron:
					maintenanceMode === "override" ? maintenanceCron : null,
			};
			const holdBefore = org.operational.auditLegalHold;
			if (legalHold && (!holdBefore || holdBefore.reason !== legalHoldReason.trim())) {
				body.auditLegalHold = { reason: legalHoldReason.trim() };
			} else if (!legalHold && holdBefore) {
				body.auditLegalHold = null;
			}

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

	type TenantTab = "overview" | "billing" | "spend" | "operations";
	type FlagView = "all" | "on" | "off" | "override";

	const TENANT_TABS: { id: TenantTab; label: string }[] = [
		{ id: "overview", label: "Overview" },
		{ id: "billing", label: "Billing" },
		{ id: "spend", label: "Credit spend" },
		{ id: "operations", label: "Operations" },
	];

	function tabFromHash(hash: string): TenantTab {
		const id = hash.replace(/^#/, "").trim();
		return TENANT_TABS.some((item) => item.id === id) ? (id as TenantTab) : "overview";
	}

	function labelize(value: string | null | undefined): string {
		if (!value) return "—";
		return value.replace(/[_-]/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
	}

	function formatCredits(value: number | null | undefined): string {
		if (value == null) return "—";
		return value.toLocaleString();
	}

	function statusBadgeClass(status: string): string {
		if (status === "active") {
			return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300";
		}
		if (status === "suspended") {
			return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300";
		}
		return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
	}

	let tab = $state<TenantTab>("overview");
	let visited = $state<Record<TenantTab, boolean>>({
		overview: true,
		billing: false,
		spend: false,
		operations: false,
	});
	let flagView = $state<FlagView>("all");
	let flagQuery = $state("");
	let copiedField = $state<"slug" | "id" | null>(null);

	function markVisited(next: TenantTab) {
		if (visited[next]) return;
		visited = { ...visited, [next]: true };
	}

	function setTab(next: TenantTab) {
		tab = next;
		markVisited(next);
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.hash = next;
		history.replaceState(null, "", url);
	}

	function openEdit() {
		if (!org) return;
		editName = org.name;
		editPlan = org.plan;
		editOpen = true;
	}

	function closeEdit() {
		editOpen = false;
		if (!org) return;
		editName = org.name;
		editPlan = org.plan;
	}

	async function copyField(value: string, field: "slug" | "id") {
		try {
			await navigator.clipboard.writeText(value);
			copiedField = field;
			setTimeout(() => {
				if (copiedField === field) copiedField = null;
			}, 1500);
		} catch {
			copiedField = null;
		}
	}

	function flagShownOn(flag: OperationalFlagState): boolean {
		return flag.effective;
	}

	function flagShownOverride(flag: OperationalFlagState): boolean {
		return flag.override != null;
	}

	const planChoices = $derived.by(() => {
		const choices: string[] = [...PLANS];
		if (org?.plan && !choices.includes(org.plan)) choices.unshift(org.plan);
		return choices;
	});

	const usageMeters = $derived.by(() => {
		const billing = org?.billing;
		if (!billing) return [];
		const specs: { label: string; used?: number; max?: number; unit: string }[] = [
			{ label: "Seats", used: billing.usage?.currentSeats, max: billing.limits?.maxSeats, unit: "" },
			{
				label: "Benchmarks this month",
				used: billing.usage?.benchmarksThisMonth,
				max: billing.limits?.maxBenchmarksPerMonth,
				unit: "",
			},
			{
				label: "Dataset storage",
				used: billing.usage?.datasetStorageUsedMb,
				max: billing.limits?.maxDatasetStorageMb,
				unit: " MB",
			},
		];
		return specs
			.filter((row) => row.used != null || row.max != null)
			.map((row) => {
				const used = row.used ?? null;
				const max = row.max ?? null;
				const pct =
					used != null && max != null && max > 0 ? Math.min(100, Math.round((used / max) * 100)) : null;
				return { label: row.label, used, max, unit: row.unit, pct };
			});
	});

	const flagSummary = $derived.by(() => {
		const flags = org?.operational?.featureFlags ?? [];
		return {
			total: flags.length,
			on: flags.filter((flag) => flag.effective).length,
			overrides: flags.filter((flag) => flag.override != null).length,
		};
	});

	const visibleFlags = $derived.by(() => {
		const flags = org?.operational?.featureFlags ?? [];
		const query = flagQuery.trim().toLowerCase();
		return flags.filter((flag) => {
			if (flagView === "on" && !flagShownOn(flag)) return false;
			if (flagView === "off" && flagShownOn(flag)) return false;
			if (flagView === "override" && !flagShownOverride(flag)) return false;
			if (!query) return true;
			const label = flagLabel(flag).toLowerCase();
			return label.includes(query) || flag.key.toLowerCase().includes(query);
		});
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		const next = tabFromHash(window.location.hash);
		tab = next;
		markVisited(next);
		const onHashChange = () => {
			const fromHash = tabFromHash(window.location.hash);
			tab = fromHash;
			markVisited(fromHash);
		};
		window.addEventListener("hashchange", onHashChange);
		return () => window.removeEventListener("hashchange", onHashChange);
	});

	$effect(() => {
		if (!org?.name || typeof document === "undefined") return;
		document.title = `${org.name} — Tenant`;
	});

	$effect(() => {
		const _ = orgId;
		fetchDetail();
	});
</script>

<div class="space-y-6">
	<a
		href="/app/admin/tenants"
		class="inline-flex items-center text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
	>
		← Tenants
	</a>

	{#if error}
		<div
			class="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950/40"
			role="alert"
		>
			<p class="text-sm text-red-700 dark:text-red-300">{error}</p>
			<button
				type="button"
				class="shrink-0 text-sm font-medium text-red-700 hover:text-red-900 dark:text-red-300 dark:hover:text-red-100"
				onclick={() => (error = null)}
			>
				Dismiss
			</button>
		</div>
	{/if}

	{#if loading && !org}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading tenant…</p>
	{:else if org}
		<header class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
			<div class="min-w-0">
				<div class="flex flex-wrap items-center gap-2">
					<h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{org.name}</h1>
					<span class="inline-flex rounded-md px-2 py-0.5 text-xs font-medium {statusBadgeClass(org.status)}">
						{labelize(org.status)}
					</span>
					<span class="inline-flex rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-950/40 dark:text-brand-300">
						{labelize(org.plan)}
					</span>
				</div>
				<p class="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
					<span class="font-mono text-slate-700 dark:text-slate-300">{org.slug}</span>
					<span aria-hidden="true"> · </span>
					Created {formatDate(org.createdAt)}
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<button aria-busy={assumeLoading}
					type="button"
					disabled={assumeLoading}
					onclick={assumeOrg}
					class="btn btn--primary"
				>
					{assumeLoading ? "Switching…" : "Assume organization"}
				</button>
				<button type="button" disabled={actionLoading} onclick={openEdit} class="btn btn--secondary disabled:cursor-not-allowed disabled:opacity-50">
					Edit
				</button>
				{#if org.status === "active"}
					<button
						type="button"
						disabled={actionLoading}
						onclick={() => (suspendConfirmOpen = true)}
						class="rounded-button border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-700 dark:bg-gray-800 dark:text-amber-300 dark:hover:bg-amber-950/30"
					>
						Suspend
					</button>
				{:else}
					<button
						type="button"
						disabled={actionLoading}
						onclick={activateOrg}
						class="rounded-button border border-green-300 bg-white px-4 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50 dark:border-green-700 dark:bg-gray-800 dark:text-green-300 dark:hover:bg-green-950/30"
					>
						Activate
					</button>
				{/if}
			</div>
		</header>

		<div class="sticky top-14 z-20 -mx-4 bg-slate-50 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 dark:bg-gray-950">
			<div
				class="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-gray-700"
				role="tablist"
				aria-label="Tenant sections"
			>
				{#each TENANT_TABS as item (item.id)}
					<button
						type="button"
						role="tab"
						id="tenant-tab-{item.id}"
						aria-selected={tab === item.id}
						aria-controls="tenant-panel-{item.id}"
						onclick={() => setTab(item.id)}
						class="inline-flex shrink-0 items-center border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-4
							{tab === item.id
							? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
							: 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-gray-600 dark:hover:text-white'}"
					>
						{item.label}
						{#if item.id === "billing" && !org.billing}
							<span class="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
								Missing
							</span>
						{/if}
						{#if item.id === "operations" && flagSummary.overrides > 0}
							<span class="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
								{flagSummary.overrides}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		</div>

		{#if visited.overview}
			<div
				id="tenant-panel-overview"
				role="tabpanel"
				aria-labelledby="tenant-tab-overview"
				hidden={tab !== "overview"}
				class="space-y-4"
			>
				<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
					<div class="card h-full">
						<div class="card-body">
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Members</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{org.memberCount}</p>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">People with access</p>
						</div>
					</div>
					<div class="card h-full">
						<div class="card-body">
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Teams</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{org.teamCount}</p>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">In this tenant</p>
						</div>
					</div>
					<button type="button" class="card h-full w-full text-left transition-colors hover:border-brand-300 dark:hover:border-brand-700" onclick={() => setTab("billing")}>
						<div class="card-body">
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Credits</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
								{org.billing ? formatCredits(org.billing.creditBalance) : "—"}
							</p>
							<p class="mt-1 text-xs text-brand-600 dark:text-brand-400">View billing</p>
						</div>
					</button>
					<button type="button" class="card h-full w-full text-left transition-colors hover:border-brand-300 dark:hover:border-brand-700" onclick={() => setTab("operations")}>
						<div class="card-body">
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Flags on</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
								{flagSummary.on}<span class="text-base font-medium text-slate-400">/{flagSummary.total}</span>
							</p>
							<p class="mt-1 text-xs text-brand-600 dark:text-brand-400">View operations</p>
						</div>
					</button>
				</div>

				<div class="grid gap-4 lg:grid-cols-2">
					<section class="card">
						<div class="card-header">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Account</h2>
						</div>
						<div class="card-body">
							<dl class="grid gap-4 sm:grid-cols-2">
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Slug</dt>
									<dd class="mt-1 flex items-center gap-2">
										<span class="truncate font-mono text-sm text-slate-900 dark:text-white">{org.slug}</span>
										<button type="button" class="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400" onclick={() => copyField(org?.slug ?? "", "slug")}>
											{copiedField === "slug" ? "Copied" : "Copy"}
										</button>
									</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Organization id</dt>
									<dd class="mt-1 flex items-center gap-2">
										<span class="truncate font-mono text-sm text-slate-900 dark:text-white">{org._id}</span>
										<button type="button" class="shrink-0 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400" onclick={() => copyField(org?._id ?? "", "id")}>
											{copiedField === "id" ? "Copied" : "Copy"}
										</button>
									</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Created</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">{formatDate(org.createdAt)}</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Updated</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">{formatDate(org.updatedAt)}</dd>
								</div>
							</dl>
						</div>
					</section>

					<section class="card">
						<div class="card-header flex items-center justify-between gap-3">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">At a glance</h2>
							<button type="button" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400" onclick={() => setTab("billing")}>
								Billing
							</button>
						</div>
						<div class="card-body space-y-3 text-sm">
							{#if org.billing}
								<dl class="grid gap-3 sm:grid-cols-2">
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Billing status</dt>
										<dd class="mt-1">
											<span class="inline-flex rounded-md px-2 py-0.5 text-xs font-medium {statusBadgeClass(org.billing.status ?? "")}">
												{labelize(org.billing.status)}
											</span>
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Period ends</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">{formatDate(org.billing.currentPeriodEndsAt)}</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Audit retention</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational ? `${org.operational.auditLogRetention.effective} weeks` : "—"}
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Audit legal hold</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational.auditLegalHold
												? `On since ${new Date(org.operational.auditLegalHold.since).toLocaleDateString()}: ${org.operational.auditLegalHold.reason}`
												: "Off"}
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">API rate limit</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational ? `${org.operational.apiRateLimitPerMinute.effective} / min` : "—"}
										</dd>
									</div>
								</dl>
								{#if flagSummary.overrides > 0}
									<p class="text-xs text-amber-700 dark:text-amber-300">
										{flagSummary.overrides} operational {flagSummary.overrides === 1 ? "override" : "overrides"} on this tenant.
									</p>
								{/if}
							{:else}
								<p class="text-amber-800 dark:text-amber-200">
									No billing account yet. Plan changes and credits stay blocked until one exists for the {labelize(org.plan)} plan.
								</p>
								<button aria-busy={actionLoading}
									type="button"
									class="btn btn--primary"
									disabled={actionLoading}
									onclick={createBillingAccount}
								>
									{actionLoading ? "Creating…" : "Create billing account"}
								</button>
							{/if}
						</div>
					</section>
				</div>
			</div>
		{/if}

		{#if visited.billing}
			<div
				id="tenant-panel-billing"
				role="tabpanel"
				aria-labelledby="tenant-tab-billing"
				hidden={tab !== "billing"}
				class="space-y-4"
			>
				{#if org.billing}
					<section class="card">
						<div class="card-header flex flex-wrap items-center justify-between gap-3">
							<div>
								<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Billing account</h2>
								<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Plan, balance, limits, and usage for this tenant.</p>
							</div>
							<button type="button" class="btn btn--secondary" onclick={() => (addCreditsOpen = true)}>
								Add credits
							</button>
						</div>
						<div class="card-body space-y-5">
							<dl class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Status</dt>
									<dd class="mt-1">
										<span class="inline-flex rounded-md px-2 py-0.5 text-xs font-medium {statusBadgeClass(org.billing.status ?? "")}">
											{labelize(org.billing.status)}
										</span>
									</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Plan</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">{labelize(org.billing.plan ?? org.billing.tier)}</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Credits</dt>
									<dd class="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{formatCredits(org.billing.creditBalance)}</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Current period ends</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">{formatDate(org.billing.currentPeriodEndsAt)}</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Trial ends</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">{formatDate(org.billing.trialEndsAt)}</dd>
								</div>
								<div>
									<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Stripe</dt>
									<dd class="mt-1 text-sm text-slate-900 dark:text-white">
										{org.billing.stripeSubscriptionId
											? "Subscription active"
											: org.billing.stripeCustomerId
												? "Customer linked"
												: "Not linked"}
									</dd>
								</div>
							</dl>

							{#if usageMeters.length > 0}
								<div>
									<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Limits and usage</h3>
									<ul class="mt-3 space-y-3">
										{#each usageMeters as row (row.label)}
											<li>
												<div class="flex items-baseline justify-between gap-3 text-sm">
													<span class="text-slate-700 dark:text-slate-200">{row.label}</span>
													<span class="tabular-nums text-slate-900 dark:text-white">
														{#if row.used != null && row.max != null}
															{row.used.toLocaleString()}{row.unit} / {row.max.toLocaleString()}{row.unit}
														{:else if row.used != null}
															{row.used.toLocaleString()}{row.unit}
														{:else if row.max != null}
															Limit {row.max.toLocaleString()}{row.unit}
														{/if}
													</span>
												</div>
												{#if row.pct != null}
													<div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-gray-700" role="meter" aria-valuenow={row.pct} aria-valuemin={0} aria-valuemax={100} aria-label={row.label}>
														<div
															class="h-full rounded-full {row.pct >= 90 ? 'bg-amber-500' : 'bg-brand-600'}"
															style:width="{row.pct}%"
														></div>
													</div>
												{/if}
											</li>
										{/each}
									</ul>
								</div>
							{/if}
						</div>
					</section>
				{:else}
					<section class="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
						<h2 class="text-sm font-semibold text-amber-950 dark:text-amber-100">No billing account</h2>
						<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">
							Create one from the current {labelize(org.plan)} plan so credits, limits, and purchase history can be managed.
						</p>
						<button aria-busy={actionLoading}
							type="button"
							disabled={actionLoading}
							onclick={createBillingAccount}
							class="btn btn--primary mt-3"
						>
							{actionLoading ? "Creating…" : "Create billing account"}
						</button>
					</section>
				{/if}

				<PurchaseHistoryPanel {orgId} refreshToken={historyRefresh} />
			</div>
		{/if}

		{#if visited.spend}
			<div
				id="tenant-panel-spend"
				role="tabpanel"
				aria-labelledby="tenant-tab-spend"
				hidden={tab !== "spend"}
			>
				<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
					<a class="text-brand-600 dark:text-brand-400 hover:underline" href={`/app/admin/spend?org=${orgId}`}>
						Open this organization in Spend
					</a>
					for the full report, including provider charges across tenants.
				</p>
				<CreditSpendReport {orgId} spendUrl={`/api/admin/spend/organizations/${orgId}`} />
			</div>
		{/if}

		{#if visited.operations}
			<div
				id="tenant-panel-operations"
				role="tabpanel"
				aria-labelledby="tenant-tab-operations"
				hidden={tab !== "operations"}
			>
				{#if org.operational}
					<section class="card">
						<div class="card-header flex flex-wrap items-start justify-between gap-3">
							<div>
								<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Operational controls</h2>
								<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
									A force on or off applies until Features saves a selected list that includes this tenant. Saving that list clears a force-off. These settings are superadmin only.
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
									class="btn btn--secondary"
								>
									Edit settings
								</button>
							{/if}
						</div>
						<div class="card-body space-y-5">
							{#if opsError}
								<p class="text-sm text-red-600 dark:text-red-400" role="alert">{opsError}</p>
							{/if}

							{#if opsEditOpen}
								<div class="grid gap-4 sm:grid-cols-2">
									<div class="form-group">
										<label for="ops-retention-mode" class="form-label">Audit log retention</label>
										<select id="ops-retention-mode" bind:value={retentionMode} class="form-select">
											<option value="default">Plan default ({org.operational.auditLogRetention.planDefault} weeks)</option>
											<option value="override">Override</option>
										</select>
										{#if retentionMode === "override"}
											<input
												type="number"
												min="1"
												bind:value={retentionWeeks}
												class="form-input"
												aria-label="Retention weeks override"
											/>
										{/if}
									</div>
									<div class="form-group">
										<label for="ops-file-retention-mode" class="form-label">Uploaded case files</label>
										<select id="ops-file-retention-mode" bind:value={fileRetentionMode} class="form-select">
											<option value="keep">Keep until deleted</option>
											<option value="days">Delete after a number of days</option>
										</select>
										{#if fileRetentionMode === "days"}
											<input
												type="number"
												min="1"
												bind:value={fileRetentionDays}
												class="form-input"
												aria-label="Days to keep uploaded case files"
											/>
										{/if}
									</div>
									<div class="form-group sm:col-span-2">
										<label class="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
											<input type="checkbox" bind:checked={legalHold} />
											Legal hold on audit logs
										</label>
										<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">While on, no audit entries are deleted, whatever the retention says.</p>
										{#if legalHold}
											<input class="form-input mt-2" bind:value={legalHoldReason} placeholder="Reason, e.g. matter reference" aria-label="Legal hold reason" />
										{/if}
									</div>
									<div class="form-group">
										<label for="ops-rate-mode" class="form-label">API rate limit / minute</label>
										<select id="ops-rate-mode" bind:value={rateMode} class="form-select">
											<option value="default">Default ({org.operational.apiRateLimitPerMinute.planOrPlatformDefault})</option>
											<option value="override">Override</option>
										</select>
										{#if rateMode === "override"}
											<input type="number" min="1" bind:value={rateLimit} class="form-input" aria-label="Rate limit override" />
										{/if}
									</div>
									<div class="form-group sm:col-span-2">
										<label for="ops-maint-mode" class="form-label">Maintenance window</label>
										<select id="ops-maint-mode" bind:value={maintenanceMode} class="form-select">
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
												class="form-input font-mono"
												aria-label="Maintenance cron override"
											/>
											<p class="text-xs text-slate-500 dark:text-slate-400">Cron expression. Example: 0 2 * * 0 runs at 02:00 every Sunday.</p>
										{/if}
									</div>
								</div>
							{:else}
								<dl class="grid gap-4 sm:grid-cols-3 text-sm">
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Audit log retention</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational.auditLogRetention.effective} weeks
											{#if org.operational.auditLogRetention.override != null}
												<span class="text-xs font-medium text-amber-700 dark:text-amber-300">Override</span>
											{:else}
												<span class="text-xs text-slate-500">Plan default</span>
											{/if}
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Uploaded case files</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational.fileRetentionDays != null ? `Deleted after ${org.operational.fileRetentionDays} days` : "Kept until deleted"}
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">API rate limit</dt>
										<dd class="mt-1 text-slate-900 dark:text-white">
											{org.operational.apiRateLimitPerMinute.effective} / min
											{#if org.operational.apiRateLimitPerMinute.override != null}
												<span class="text-xs font-medium text-amber-700 dark:text-amber-300">Override</span>
											{/if}
										</dd>
									</div>
									<div>
										<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Maintenance window</dt>
										<dd class="mt-1 font-mono text-xs text-slate-900 dark:text-white">
											{org.operational.maintenanceWindowCron.effective || "—"}
											{#if org.operational.maintenanceWindowCron.override != null}
												<span class="font-sans text-xs font-medium text-amber-700 dark:text-amber-300">Override</span>
											{/if}
										</dd>
									</div>
								</dl>
							{/if}

							<div class="space-y-3">
								<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
									<div>
										<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Feature flags</h3>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											{visibleFlags.length} of {flagSummary.total}
											{#if flagSummary.overrides > 0}
												· {flagSummary.overrides} overridden
											{/if}
										</p>
									</div>
									<div class="flex flex-col gap-2 sm:flex-row sm:items-center">
										<div class="flex flex-wrap gap-1" role="group" aria-label="Filter feature flags">
											{#each [{ id: "all", label: "All" }, { id: "on", label: "On" }, { id: "off", label: "Off" }, { id: "override", label: "Overrides" }] as option (option.id)}
												<button
													type="button"
													aria-pressed={flagView === option.id}
													onclick={() => (flagView = option.id as FlagView)}
													class="rounded-md px-2.5 py-1 text-xs font-medium {flagView === option.id
														? 'bg-brand-600 text-white'
														: 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-gray-600 dark:text-slate-200 dark:hover:bg-gray-800'}"
												>
													{option.label}
												</button>
											{/each}
										</div>
										<input
											type="search"
											placeholder="Search flags"
											bind:value={flagQuery}
											class="form-input w-full sm:w-48"
											aria-label="Search feature flags"
										/>
									</div>
								</div>

								{#if !opsEditOpen}
									<div class="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
										<span class="inline-flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-emerald-500"></span> On</span>
										<span class="inline-flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-slate-400"></span> Off</span>
										<span class="inline-flex items-center gap-1">
											<span class="h-2 w-2 rounded-sm border border-amber-500 bg-amber-100 dark:bg-amber-900/50"></span> Override
										</span>
									</div>
								{/if}

								{#if visibleFlags.length === 0}
									<p class="text-sm text-slate-500 dark:text-slate-400">No flags match this filter.</p>
								{:else if opsEditOpen}
									<div class="max-h-96 overflow-y-auto divide-y divide-slate-200 rounded-md border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
										{#each visibleFlags as flag (flag.key)}
											{@const mode = flagMode(flag.key)}
											{@const previewOn = mode === "on" || (mode === "default" && (flag.platformEnabled ?? flag.planDefault))}
											<div class="flex flex-wrap items-center gap-3 px-3 py-2.5">
												<div class="min-w-0 flex-1">
													<p class="text-sm font-medium text-slate-900 dark:text-white">{flagLabel(flag)}</p>
													<p class="text-xs text-slate-500 dark:text-slate-400">
														{platformSettingLabel(flag)}
													</p>
												</div>
												<span
													class="inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold {previewOn
														? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
														: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}"
												>
													{previewOn ? "On" : "Off"}
												</span>
												<select
													value={mode}
													aria-label="{flagLabel(flag)} override"
													onchange={(e) =>
														setFlagOverride(
															flag.key,
															(e.currentTarget as HTMLSelectElement).value as "default" | "on" | "off",
														)}
													class="shrink-0 rounded-md border px-2 py-1.5 text-xs font-medium {mode === 'default'
														? 'border-slate-300 bg-white text-slate-700 dark:border-gray-600 dark:bg-gray-900 dark:text-slate-200'
														: mode === 'on'
															? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200'
															: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'}"
												>
													<option value="default">{platformChoiceLabel(flag)}</option>
													<option value="on">Force on</option>
													<option value="off">Force off</option>
												</select>
											</div>
										{/each}
									</div>
									<div class="flex gap-2">
										<button aria-busy={opsSaving} type="button" disabled={opsSaving} onclick={saveOperational} class="btn btn--primary">
											{opsSaving ? "Saving…" : "Save changes"}
										</button>
										<button
											type="button"
											disabled={opsSaving}
											onclick={() => {
												opsEditOpen = false;
												opsError = null;
												if (org?.operational) syncOpsForm(org.operational);
											}}
											class="btn btn--secondary"
										>
											Cancel
										</button>
									</div>
								{:else}
									<div class="grid grid-cols-1 gap-2 lg:grid-cols-2">
										{#each visibleFlags as flag (flag.key)}
											<div
												class="flex items-center justify-between gap-2 rounded-md border px-3 py-2 {flag.effective
													? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/30'
													: 'border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900/60'} {flag.override != null
													? 'ring-1 ring-amber-400/70 dark:ring-amber-500/50'
													: ''}"
											>
												<div class="min-w-0">
													<p class="truncate text-sm font-medium {flag.effective ? 'text-emerald-900 dark:text-emerald-100' : 'text-slate-600 dark:text-slate-300'}">
														{flagLabel(flag)}
													</p>
													{#if flag.override != null}
														<p class="text-[11px] font-medium text-amber-700 dark:text-amber-300">
															Override · platform was {(flag.platformEnabled ?? flag.planDefault) ? "on" : "off"}
														</p>
													{:else}
														<p class="text-[11px] text-slate-500 dark:text-slate-400">{platformSettingLabel(flag)}</p>
													{/if}
												</div>
												<span
													class="inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide {flag.effective
														? 'bg-emerald-600 text-white dark:bg-emerald-500'
														: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}"
												>
													{flag.effective ? "On" : "Off"}
												</span>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						</div>
					</section>
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400">Operational settings are not available for this tenant.</p>
				{/if}
			</div>
		{/if}

		{#if editOpen}
			<div
				class="modal p-4"
				role="dialog"
				aria-modal="true"
				aria-labelledby="edit-tenant-title"
				tabindex="-1"
				onkeydown={(event) => {
					if (event.key === "Escape") closeEdit();
				}}
				onclick={(event) => {
					if (event.target === event.currentTarget) closeEdit();
				}}
			>
				<div class="modal-panel max-w-lg">
					<div class="modal-header">
						<h2 id="edit-tenant-title" class="text-lg font-semibold text-slate-900 dark:text-white">Edit tenant</h2>
					</div>
					<div class="modal-body grid gap-4 sm:grid-cols-2">
						<div class="form-group sm:col-span-2">
							<label for="edit-name" class="form-label">Name</label>
							<input id="edit-name" type="text" bind:value={editName} class="form-input" />
						</div>
						<div class="form-group sm:col-span-2">
							<label for="edit-plan" class="form-label">Plan</label>
							<select id="edit-plan" bind:value={editPlan} class="form-select">
								{#each planChoices as plan (plan)}
									<option value={plan}>{labelize(plan)}</option>
								{/each}
							</select>
							<p class="text-xs text-slate-500 dark:text-slate-400">Saving a plan creates a billing account when this tenant does not have one.</p>
						</div>
					</div>
					<div class="modal-footer">
						<button type="button" disabled={actionLoading} onclick={closeEdit} class="btn btn--secondary">Cancel</button>
						<button aria-busy={actionLoading} type="button" disabled={actionLoading} onclick={saveEdit} class="btn btn--primary">
							{actionLoading ? "Saving…" : "Save"}
						</button>
					</div>
				</div>
			</div>
		{/if}

		{#if suspendConfirmOpen}
			<div
				class="modal p-4"
				role="dialog"
				aria-modal="true"
				aria-labelledby="suspend-title"
				tabindex="-1"
				onkeydown={(event) => {
					if (event.key === "Escape") suspendConfirmOpen = false;
				}}
				onclick={(event) => {
					if (event.target === event.currentTarget) suspendConfirmOpen = false;
				}}
			>
				<div class="modal-panel max-w-sm">
					<div class="modal-header">
						<h2 id="suspend-title" class="text-lg font-semibold text-slate-900 dark:text-white">Suspend tenant?</h2>
					</div>
					<div class="modal-body">
						<p class="text-sm text-slate-600 dark:text-slate-400">
							People in {org.name} will lose access until you activate the tenant again.
						</p>
					</div>
					<div class="modal-footer">
						<button type="button" onclick={() => (suspendConfirmOpen = false)} class="btn btn--secondary">Cancel</button>
						<button type="button" onclick={suspendOrg} class="rounded-button bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-500">
							Suspend
						</button>
					</div>
				</div>
			</div>
		{/if}

		{#if addCreditsOpen}
			<div
				class="modal p-4"
				role="dialog"
				aria-modal="true"
				aria-labelledby="credits-title"
				tabindex="-1"
				onkeydown={(event) => {
					if (event.key === "Escape" && !creditsSubmitting) addCreditsOpen = false;
				}}
				onclick={(event) => {
					if (event.target === event.currentTarget && !creditsSubmitting) addCreditsOpen = false;
				}}
			>
				<div class="modal-panel max-w-sm">
					<div class="modal-header">
						<h2 id="credits-title" class="text-lg font-semibold text-slate-900 dark:text-white">Add credits</h2>
					</div>
					<div class="modal-body space-y-3">
						<p class="text-sm text-slate-600 dark:text-slate-400">Grant benchmark credits for a promotion or a trial.</p>
						<div class="form-group">
							<label for="credits-amount" class="form-label">Amount</label>
							<input id="credits-amount" type="number" min="1" max="1000000" bind:value={creditsAmount} class="form-input" />
						</div>
						<div class="form-group">
							<label for="credits-note" class="form-label">Note</label>
							<input id="credits-note" type="text" placeholder="Trial extension, promotion" bind:value={creditsNote} class="form-input" />
						</div>
						{#if creditsError}
							<p class="text-sm text-red-600 dark:text-red-400" role="alert">{creditsError}</p>
						{/if}
					</div>
					<div class="modal-footer">
						<button type="button" disabled={creditsSubmitting} onclick={() => (addCreditsOpen = false)} class="btn btn--secondary">
							Cancel
						</button>
						<button aria-busy={creditsSubmitting} type="button" disabled={creditsSubmitting} onclick={submitAddCredits} class="btn btn--primary">
							{creditsSubmitting ? "Adding…" : "Add credits"}
						</button>
					</div>
				</div>
			</div>
		{/if}
	{:else if !loading}
		<div class="space-y-3">
			{#if !error}
				<p class="text-sm text-slate-500 dark:text-slate-400">This tenant could not be loaded.</p>
			{/if}
			<button type="button" class="btn btn--secondary" onclick={fetchDetail}>Retry</button>
		</div>
	{/if}
</div>
