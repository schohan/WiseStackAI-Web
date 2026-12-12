<script lang="ts">
	import StatusBadge from "./StatusBadge.svelte";
	import EvalRunDetailPanel from "./EvalRunDetailPanel.svelte";
	import SynthesisDetailPanel from "./SynthesisDetailPanel.svelte";
	import QuickCompareDetailPanel from "./QuickCompareDetailPanel.svelte";
	import JsonDetailModal from "./JsonDetailModal.svelte";

	type Tab = "overview" | "evals" | "synthesis" | "quick-compare" | "queue";

	interface OrgOption {
		_id: string;
		name: string;
	}

	interface EvalRunRow {
		_id: string;
		organizationId: string;
		organizationName: string | null;
		name: string;
		status: string;
		progress: number | null;
		modelCount: number;
		startedAt: string | null;
		completedAt: string | null;
		createdAt: string;
		projectId: string | null;
		definitionId: string | null;
	}

	interface ControlPlaneOverview {
		evalRunsTotal: number;
		evalRunsActive: number;
		evalRunsByStatus: Record<string, number>;
		synthesisJobsTotal: number;
		synthesisJobsActive: number;
		synthesisJobsByStatus: Record<string, number>;
		trialJobsTotal: number;
		trialJobsActive: number;
		trialJobsByStatus: Record<string, number>;
		registryRefreshJobsTotal: number;
		registryRefreshJobsActive: number;
		registryRefreshJobsByStatus: Record<string, number>;
		recentEvalRuns: EvalRunRow[];
		recentRegistryRefreshJobs: RegistryRefreshRow[];
	}

	interface RegistryRefreshRow {
		_id: string;
		status: string;
		trigger: string;
		sources: string[];
		progress: number;
		currentStep: string | null;
		modelsCreated: number;
		modelsUpdated: number;
		totalFetched: number;
		errorMessage: string | null;
		createdAt: string;
		completedAt: string | null;
	}

	interface SynthesisRow {
		_id: string;
		organizationId: string;
		organizationName: string | null;
		status: string;
		mode: string;
		provider: string;
		progress: number;
		draftSampleCount: number;
		creditsCharged: number;
		createdAt: string;
	}

	interface TrialRow {
		_id: string;
		organizationId: string;
		organizationName: string | null;
		status: string;
		categoryId: string;
		modelCount: number;
		progress: number | null;
		creditsCharged: number;
		projectId: string | null;
		createdAt: string;
		completedAt: string | null;
		errorMessage: string | null;
	}

	interface QueueJobRow {
		jobId: string;
		type: string;
		status: string;
		attempts: number;
		maxAttempts: number;
		cancelRequested: boolean;
		leaseOwner: string | null;
		lastError: string | null;
		target: { kind: "eval" | "synthesis" | "trial" | "refresh"; id: string } | null;
		createdAt: string;
		startedAt: string | null;
		finishedAt: string | null;
	}

	interface WorkerHealth {
		queued: number;
		running: number;
		oldestQueuedAt: string | null;
		expiredLeases: number;
		failedLastDay: number;
		byType: Record<string, { queued: number; running: number }>;
	}

	const LIMIT = 25;
	const EVAL_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];
	const SYNTH_STATUSES = [
		"queued",
		"parsing",
		"generating",
		"ready_for_review",
		"failed",
		"cancelled",
		"committed",
	];
	const TRIAL_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];
	const QUEUE_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];
	const QUEUE_TYPES = ["benchmark_run", "golden_synthesis", "quick_compare", "quick_prompt", "registry_refresh"];
	/** A queued job older than this means no worker is taking jobs. */
	const STALE_QUEUE_MS = 5 * 60 * 1000;

	const TAB_IDS: Tab[] = ["overview", "evals", "synthesis", "quick-compare", "queue"];

	function tabFromHash(hash: string): Tab {
		const id = hash.replace(/^#/, "").trim();
		if (id === "registry-refresh") return "overview";
		return TAB_IDS.includes(id as Tab) ? (id as Tab) : "overview";
	}

	function readInitialTab(): Tab {
		if (typeof window === "undefined") return "overview";
		return tabFromHash(window.location.hash);
	}

	function setTab(next: Tab) {
		tab = next;
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.hash = next;
		history.replaceState(null, "", url);
	}

	let tab = $state<Tab>(readInitialTab());
	let loading = $state(false);
	let error = $state<string | null>(null);

	let orgs = $state<OrgOption[]>([]);
	let filterOrgId = $state("");
	let filterStatus = $state("");
	let search = $state("");

	let overview = $state<Record<string, unknown> | null>(null);
	const queueStale = $derived.by(() => {
		const oldest = (overview?.worker as WorkerHealth | undefined)?.oldestQueuedAt;
		return oldest != null && Date.now() - new Date(oldest).getTime() > STALE_QUEUE_MS;
	});
	let evalRuns = $state<EvalRunRow[]>([]);
	let evalTotal = $state(0);
	let evalOffset = $state(0);

	let synthesisJobs = $state<SynthesisRow[]>([]);
	let synthesisTotal = $state(0);
	let synthesisOffset = $state(0);

	let trialJobs = $state<TrialRow[]>([]);
	let trialTotal = $state(0);
	let trialOffset = $state(0);
	type TrialSortKey =
		| "_id"
		| "tenant"
		| "status"
		| "categoryId"
		| "progress"
		| "modelCount"
		| "creditsCharged"
		| "createdAt";
	let trialSortKey = $state<TrialSortKey>("createdAt");
	let trialSortDir = $state<"asc" | "desc">("desc");

	let queueJobs = $state<QueueJobRow[]>([]);
	let queueTotal = $state(0);
	let queueOffset = $state(0);
	let filterType = $state("");

	let detailOpen = $state(false);
	let rerunBusy = $state(false);
	let summaryCopied = $state(false);
	let detailLoading = $state(false);
	let detailTitle = $state("");
	let detailData = $state<Record<string, unknown> | null>(null);
	let detailKind = $state<"eval" | "synthesis" | "trial">("eval");
	let detailId = $state("");
	let cancelBusy = $state(false);

	let jsonModalOpen = $state(false);
	let jsonModalTitle = $state("");
	let jsonModalData = $state<unknown>(null);

	function openJsonModal(title: string, data: unknown) {
		jsonModalTitle = title;
		jsonModalData = data;
		jsonModalOpen = true;
	}

	function closeJsonModal() {
		jsonModalOpen = false;
	}

	function statusEntries(byStatus: Record<string, number> | undefined): [string, number][] {
		if (!byStatus) return [];
		return Object.entries(byStatus).sort((a, b) => b[1] - a[1]);
	}

	function fmtProgressPct(progress: number | null): string {
		if (progress == null) return "—";
		return `${Math.round(progress * 100)}%`;
	}

	function toggleTrialSort(key: TrialSortKey) {
		if (trialSortKey === key) {
			trialSortDir = trialSortDir === "asc" ? "desc" : "asc";
			return;
		}
		trialSortKey = key;
		const textKeys: TrialSortKey[] = ["_id", "tenant", "status", "categoryId"];
		trialSortDir = textKeys.includes(key) ? "asc" : "desc";
	}

	function trialSortValue(job: TrialRow, key: TrialSortKey): string | number | null {
		switch (key) {
			case "_id":
				return job._id;
			case "tenant":
				return (job.organizationName ?? job.organizationId).toLowerCase();
			case "status":
				return job.status;
			case "categoryId":
				return job.categoryId;
			case "progress":
				return job.progress;
			case "modelCount":
				return job.modelCount;
			case "creditsCharged":
				return job.creditsCharged;
			case "createdAt":
				return job.createdAt;
		}
	}

	function compareSortValues(
		a: string | number | null,
		b: string | number | null,
		dir: "asc" | "desc",
	): number {
		if (a == null && b == null) return 0;
		if (a == null) return 1;
		if (b == null) return -1;
		const sign = dir === "asc" ? 1 : -1;
		if (typeof a === "number" && typeof b === "number") return (a - b) * sign;
		return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * sign;
	}

	const sortedTrialJobs = $derived.by(() =>
		[...trialJobs].sort((a, b) => {
			const primary = compareSortValues(
				trialSortValue(a, trialSortKey),
				trialSortValue(b, trialSortKey),
				trialSortDir,
			);
			if (primary !== 0) return primary;
			return a._id.localeCompare(b._id);
		}),
	);

	async function fetchOrgs() {
		try {
			const res = await fetch("/api/admin/organizations?limit=200", { credentials: "include" });
			if (!res.ok) return;
			const data = (await res.json()) as { organizations?: OrgOption[] };
			orgs = data.organizations ?? [];
		} catch {
			// ignore
		}
	}

	async function fetchOverview() {
		loading = true;
		error = null;
		try {
			const res = await fetch("/api/admin/ops/overview", { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			overview = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load overview";
		} finally {
			loading = false;
		}
	}

	async function fetchEvalRuns() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(evalOffset),
			});
			if (filterOrgId) params.set("organizationId", filterOrgId);
			if (filterStatus) params.set("status", filterStatus);
			if (search.trim()) params.set("search", search.trim());
			const res = await fetch(`/api/admin/ops/eval-runs?${params}`, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { runs: EvalRunRow[]; total: number };
			evalRuns = data.runs;
			evalTotal = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load eval runs";
		} finally {
			loading = false;
		}
	}

	async function fetchSynthesisJobs() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(synthesisOffset),
			});
			if (filterOrgId) params.set("organizationId", filterOrgId);
			if (filterStatus) params.set("status", filterStatus);
			const res = await fetch(`/api/admin/ops/synthesis-jobs?${params}`, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { jobs: SynthesisRow[]; total: number };
			synthesisJobs = data.jobs;
			synthesisTotal = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load synthesis jobs";
		} finally {
			loading = false;
		}
	}

	async function fetchQuickCompareJobs() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(trialOffset),
			});
			if (filterOrgId) params.set("organizationId", filterOrgId);
			if (filterStatus) params.set("status", filterStatus);
			const res = await fetch(`/api/admin/ops/quick-compare-jobs?${params}`, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { jobs: TrialRow[]; total: number };
			trialJobs = data.jobs;
			trialTotal = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load match jobs";
		} finally {
			loading = false;
		}
	}

	async function fetchQueueJobs() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({ limit: String(LIMIT), offset: String(queueOffset) });
			if (filterType) params.set("type", filterType);
			if (filterStatus) params.set("status", filterStatus);
			const res = await fetch(`/api/admin/ops/queue-jobs?${params}`, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { jobs: QueueJobRow[]; total: number };
			queueJobs = data.jobs;
			queueTotal = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load queued jobs";
		} finally {
			loading = false;
		}
	}

	function openQueueTarget(job: QueueJobRow) {
		if (!job.target) return;
		if (job.target.kind === "eval") void openEvalDetail(job.target.id);
		else if (job.target.kind === "synthesis") void openSynthesisDetail(job.target.id);
		else if (job.target.kind === "refresh") window.location.href = `/app/admin/jobs?runId=${job.target.id}`;
		else void openQuickCompareDetail(job.target.id);
	}

	function ageLabel(iso: string | null): string {
		if (!iso) return "—";
		const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
		if (minutes < 1) return "under a minute";
		if (minutes < 60) return `${minutes} min`;
		return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
	}

	function refreshActiveTab() {
		if (tab === "overview") void fetchOverview();
		else if (tab === "evals") void fetchEvalRuns();
		else if (tab === "synthesis") void fetchSynthesisJobs();
		else if (tab === "quick-compare") void fetchQuickCompareJobs();
		else void fetchQueueJobs();
	}

	async function openEvalDetail(runId: string) {
		detailKind = "eval";
		detailId = runId;
		detailTitle = `Eval run ${runId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		try {
			const path = `/api/admin/ops/eval-runs/${runId}`;
			const res = await fetch(path, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	async function openSynthesisDetail(jobId: string) {
		detailKind = "synthesis";
		detailId = jobId;
		detailTitle = `Synthesis job ${jobId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		try {
			const path = `/api/admin/ops/synthesis-jobs/${jobId}`;
			const res = await fetch(path, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	async function openQuickCompareDetail(jobId: string) {
		detailKind = "trial";
		detailId = jobId;
		detailTitle = `Quick Compare job ${jobId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		try {
			const path = `/api/admin/ops/quick-compare-jobs/${jobId}`;
			const res = await fetch(path, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	async function copySupportSummary() {
		const cp = detailData?.controlPlane as Record<string, unknown> | undefined;
		if (!cp) return;
		const lines = [
			`Run ${cp._id ?? ""}`,
			`Name ${cp.name ?? ""}`,
			`Status ${cp.status ?? ""}`,
			`Tenant ${cp.organizationId ?? ""}`,
			`Project ${cp.projectId ?? ""}`,
			`Definition ${cp.definitionId ?? ""}`,
			`Failure code ${cp.failureCode ?? ""}`,
			`Customer message ${cp.errorMessage ?? ""}`,
			`Detail ${cp.failureDetail ?? (cp.status === "failed" ? "Original detail was not retained." : "")}`,
			`Started ${cp.startedAt ?? ""}`,
			`Completed ${cp.completedAt ?? ""}`,
		];
		await navigator.clipboard.writeText(lines.join("\n"));
		summaryCopied = true;
	}

	function benchmarkHref(cp: Record<string, unknown> | undefined): string | null {
		if (!cp?.projectId) return null;
		const definitionId = String(cp.definitionId ?? cp._id ?? "");
		if (!definitionId) return null;
		return `/app/projects/${cp.projectId}/benchmark/${definitionId}`;
	}

	async function rerunDetail() {
		if (!detailId) return;
		const confirmed = window.confirm(
			"Start a new run for this benchmark? This spends the tenant's credits.",
		);
		if (!confirmed) return;
		rerunBusy = true;
		try {
			const res = await fetch(`/api/admin/ops/eval-runs/${detailId}?action=rerun`, {
				method: "POST",
				credentials: "include",
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, string>;
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			refreshActiveTab();
			if (data.runId) await openEvalDetail(data.runId);
		} catch (err) {
			alert(err instanceof Error ? err.message : "Re-run failed");
		} finally {
			rerunBusy = false;
		}
	}

	async function cancelDetailJob() {
		if (!detailId) return;
		cancelBusy = true;
		try {
			const path =
				detailKind === "eval"
					? `/api/admin/ops/eval-runs/${detailId}?action=cancel`
					: detailKind === "trial"
						? `/api/admin/ops/quick-compare-jobs/${detailId}?action=cancel`
						: `/api/admin/ops/synthesis-jobs/${detailId}?action=cancel`;
			const res = await fetch(path, { method: "POST", credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			refreshActiveTab();
			if (detailKind === "eval") await openEvalDetail(detailId);
			else if (detailKind === "trial") await openQuickCompareDetail(detailId);
			else await openSynthesisDetail(detailId);
		} catch (err) {
			alert(err instanceof Error ? err.message : "Cancel failed");
		} finally {
			cancelBusy = false;
		}
	}

	function fmtTime(value: string | null | undefined): string {
		if (!value) return "—";
		return new Date(value).toLocaleString();
	}

	function orgLink(orgId: string, name: string | null | undefined): string {
		return name ?? orgId.slice(0, 8) + "…";
	}

	function canCancel(status: string): boolean {
		return ["queued", "running", "parsing", "generating"].includes(status);
	}

	let openedRunFromQuery = false;

	$effect(() => {
		fetchOrgs();
		if (openedRunFromQuery) return;
		const run = new URLSearchParams(window.location.search).get("run");
		if (!run) return;
		openedRunFromQuery = true;
		void openEvalDetail(run);
	});

	$effect(() => {
		if (window.location.hash.replace(/^#/, "").trim() === "registry-refresh") {
			window.location.replace("/app/admin/jobs");
			return;
		}
		tab = tabFromHash(window.location.hash);
		const onHashChange = () => {
			tab = tabFromHash(window.location.hash);
		};
		window.addEventListener("hashchange", onHashChange);
		return () => window.removeEventListener("hashchange", onHashChange);
	});

	$effect(() => {
		const activeTab = tab;
		if (activeTab === "overview") fetchOverview();
		else if (activeTab === "evals") {
			const _ = [evalOffset, filterOrgId, filterStatus, search];
			fetchEvalRuns();
		} else if (activeTab === "synthesis") {
			const _ = [synthesisOffset, filterOrgId, filterStatus];
			fetchSynthesisJobs();
		} else if (activeTab === "quick-compare") {
			const _ = [trialOffset, filterOrgId, filterStatus];
			fetchQuickCompareJobs();
		} else {
			const _ = [queueOffset, filterType, filterStatus];
			fetchQueueJobs();
		}
	});
</script>

{#snippet trialSortHeader(label: string, key: TrialSortKey)}
	<th
		class="px-3 py-2 text-left text-xs uppercase text-slate-500"
		aria-sort={trialSortKey === key ? (trialSortDir === "asc" ? "ascending" : "descending") : "none"}
	>
		<button
			type="button"
			class="inline-flex items-center gap-1 uppercase hover:text-slate-800 dark:hover:text-slate-200"
			onclick={() => toggleTrialSort(key)}
		>
			{label}
			{#if trialSortKey === key}
				<span aria-hidden="true">{trialSortDir === "asc" ? "↑" : "↓"}</span>
			{/if}
		</button>
	</th>
{/snippet}

<div class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<nav
			class="flex flex-wrap gap-1 sm:gap-2 border-b border-slate-200 dark:border-gray-700 -mb-px min-w-0"
			role="tablist"
			aria-label="Ops sections"
		>
			{#each [
				{ id: "overview", label: "Overview" },
				{ id: "evals", label: "Eval runs" },
				{ id: "synthesis", label: "Synthesis" },
				{ id: "quick-compare", label: "Quick Compare" },
				{ id: "queue", label: "Job queue" },
			] as item}
				<button
					type="button"
					role="tab"
					aria-selected={tab === item.id}
					onclick={() => setTab(item.id as Tab)}
					class="shrink-0 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap
						{tab === item.id
						? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
						: 'border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 hover:text-slate-900 dark:hover:border-gray-600 dark:hover:text-white'}"
				>
					{item.label}
				</button>
			{/each}
		</nav>
		<button
			type="button"
			onclick={refreshActiveTab}
			disabled={loading}
			class="btn btn--secondary btn--sm shrink-0"
		>
			Refresh
		</button>
	</div>

	{#if tab !== "overview"}
		<div class="flex flex-wrap items-end gap-3">
			{#if tab === "queue"}
			<div>
				<label for="ops-type" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Type</label>
				<select
					id="ops-type"
					bind:value={filterType}
					class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				>
					<option value="">All types</option>
					{#each QUEUE_TYPES as t}
						<option value={t}>{t}</option>
					{/each}
				</select>
			</div>
			{:else}
			<div>
				<label for="ops-org" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Tenant</label>
				<select
					id="ops-org"
					bind:value={filterOrgId}
					class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				>
					<option value="">All tenants</option>
					{#each orgs as o}
						<option value={o._id}>{o.name}</option>
					{/each}
				</select>
			</div>
			{/if}
			<div>
				<label for="ops-status" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Status</label>
				<select
					id="ops-status"
					bind:value={filterStatus}
					class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				>
					<option value="">All statuses</option>
					{#each tab === "evals" ? EVAL_STATUSES : tab === "quick-compare" ? TRIAL_STATUSES : tab === "queue" ? QUEUE_STATUSES : SYNTH_STATUSES as s}
						<option value={s}>{s}</option>
					{/each}
				</select>
			</div>
			{#if tab === "evals"}
				<div>
					<label for="ops-search" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Search</label>
					<input
						id="ops-search"
						type="search"
						bind:value={search}
						placeholder="Name or run ID"
						class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					/>
				</div>
			{/if}
		</div>
	{/if}

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	{#if tab === "overview"}
		{#if loading && !overview}
			<p class="text-sm text-slate-500">Loading overview…</p>
		{:else if overview}
			{@const worker = overview.worker as WorkerHealth}
			{@const cp = overview.controlPlane as ControlPlaneOverview}
			<div class="grid gap-4 lg:grid-cols-2">
				<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Workers</h2>
						<button type="button" onclick={() => setTab("queue")} class="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
							Open job queue
						</button>
					</div>
					<dl class="grid grid-cols-2 gap-2 text-sm">
						<dt class="text-slate-500">Queued</dt>
						<dd>{worker.queued}</dd>
						<dt class="text-slate-500">Running</dt>
						<dd>{worker.running}</dd>
						<dt class="text-slate-500">Oldest queued</dt>
						<dd class={queueStale ? "text-amber-700 dark:text-amber-400 font-medium" : ""}>{ageLabel(worker.oldestQueuedAt)}</dd>
						<dt class="text-slate-500">Lapsed leases</dt>
						<dd class={worker.expiredLeases > 0 ? "text-amber-700 dark:text-amber-400 font-medium" : ""}>{worker.expiredLeases}</dd>
						<dt class="text-slate-500">Failed, last 24 h</dt>
						<dd>{worker.failedLastDay}</dd>
					</dl>
					{#if queueStale}
						<p class="text-xs text-amber-700 dark:text-amber-400">
							Jobs have waited over 5 minutes. Check that a worker is running (<code>ROLE=worker</code> or <code>ROLE=all</code>).
						</p>
					{/if}
					{#if worker.expiredLeases > 0}
						<p class="text-xs text-amber-700 dark:text-amber-400">
							A worker stopped mid-job. Another worker picks the job up again.
						</p>
					{/if}
					{#if Object.keys(worker.byType).length > 0}
						<div class="overflow-x-auto rounded-md border border-slate-200 dark:border-gray-700">
							<table class="min-w-full text-sm">
								<thead class="bg-slate-50 dark:bg-gray-800/50">
									<tr>
										<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Type</th>
										<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Queued</th>
										<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Running</th>
									</tr>
								</thead>
								<tbody>
									{#each Object.entries(worker.byType) as [type, counts]}
										<tr class="border-t border-slate-200 dark:border-gray-700">
											<td class="px-3 py-2 font-mono text-xs">{type}</td>
											<td class="px-3 py-2">{counts.queued}</td>
											<td class="px-3 py-2">{counts.running}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</section>
				<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Runs</h2>
					<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<div>
							<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">Eval runs</h3>
							<p class="text-sm font-medium text-slate-900 dark:text-white mb-2">
								{cp.evalRunsActive} active / {cp.evalRunsTotal} total
							</p>
							<table class="min-w-full text-xs">
								<tbody>
									{#each statusEntries(cp.evalRunsByStatus) as [status, count]}
										<tr>
											<td class="py-1 pr-3"><StatusBadge status={status} /></td>
											<td class="py-1 text-right tabular-nums">{count}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						<div>
							<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">Synthesis jobs</h3>
							<p class="text-sm font-medium text-slate-900 dark:text-white mb-2">
								{cp.synthesisJobsActive} active / {cp.synthesisJobsTotal} total
							</p>
							<table class="min-w-full text-xs">
								<tbody>
									{#each statusEntries(cp.synthesisJobsByStatus) as [status, count]}
										<tr>
											<td class="py-1 pr-3"><StatusBadge status={status} /></td>
											<td class="py-1 text-right tabular-nums">{count}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						<div>
							<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">Quick Compare jobs</h3>
							<p class="text-sm font-medium text-slate-900 dark:text-white mb-2">
								{cp.trialJobsActive ?? 0} active / {cp.trialJobsTotal ?? 0} total
							</p>
							<table class="min-w-full text-xs">
								<tbody>
									{#each statusEntries(cp.trialJobsByStatus) as [status, count]}
										<tr>
											<td class="py-1 pr-3"><StatusBadge status={status} /></td>
											<td class="py-1 text-right tabular-nums">{count}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						<div>
							<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">Registry refresh</h3>
							<p class="text-sm font-medium text-slate-900 dark:text-white mb-2">
								{cp.registryRefreshJobsActive} active / {cp.registryRefreshJobsTotal} total
							</p>
							<table class="min-w-full text-xs">
								<tbody>
									{#each statusEntries(cp.registryRefreshJobsByStatus) as [status, count]}
										<tr>
											<td class="py-1 pr-3"><StatusBadge status={status} /></td>
											<td class="py-1 text-right tabular-nums">{count}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</div>
					<a href="/app/admin/audit" class="text-sm text-brand-600 dark:text-brand-400 hover:underline">
						View tenant audit log →
					</a>
				</section>
			</div>

			<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
				<div class="flex items-center justify-between gap-3">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Recent eval runs</h2>
					<button
						type="button"
						onclick={() => setTab("evals")}
						class="text-sm text-brand-600 dark:text-brand-400 hover:underline"
					>
						View all →
					</button>
				</div>
				<div class="overflow-x-auto rounded-md border border-slate-200 dark:border-gray-700">
					<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800/50">
							<tr>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Run</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Tenant</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Progress</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Models</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Created</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each cp.recentEvalRuns ?? [] as run}
								<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
									<td class="px-3 py-2">
										<div class="font-medium text-slate-900 dark:text-white">{run.name}</div>
										<div class="font-mono text-xs text-slate-500">{run._id}</div>
									</td>
									<td class="px-3 py-2">
										<a
											href="/app/admin/tenants/{run.organizationId}"
											class="text-brand-600 dark:text-brand-400 hover:underline"
										>
											{orgLink(run.organizationId, run.organizationName)}
										</a>
									</td>
									<td class="px-3 py-2"><StatusBadge status={run.status} /></td>
									<td class="px-3 py-2">{fmtProgressPct(run.progress)}</td>
									<td class="px-3 py-2">{run.modelCount}</td>
									<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(run.createdAt)}</td>
									<td class="px-3 py-2">
										<button
											type="button"
											onclick={() => openEvalDetail(run._id)}
											class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
										>
											View
										</button>
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="7" class="px-3 py-4 text-slate-500">No eval runs yet.</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
				<div class="flex items-center justify-between gap-3">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Recent registry refresh jobs</h2>
					<a
						href="/app/admin/jobs"
						class="text-sm text-brand-600 dark:text-brand-400 hover:underline"
					>
						View all →
					</a>
				</div>
				<div class="overflow-x-auto rounded-md border border-slate-200 dark:border-gray-700">
					<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800/50">
							<tr>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Progress</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Models</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Created</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each cp.recentRegistryRefreshJobs ?? [] as job}
								<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
									<td class="px-3 py-2 font-mono text-xs">{job._id}</td>
									<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
									<td class="px-3 py-2">{fmtProgressPct(job.progress)}</td>
									<td class="px-3 py-2 text-xs">
										+{job.modelsCreated} / ~{job.modelsUpdated} upd
									</td>
									<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
									<td class="px-3 py-2">
										<a
											href={`/app/admin/jobs?runId=${job._id}`}
											class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
										>
											View
										</a>
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="6" class="px-3 py-4 text-slate-500">No registry refresh jobs yet.</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}
	{:else if tab === "evals"}
		{#if loading && evalRuns.length === 0}
			<p class="text-sm text-slate-500">Loading eval runs…</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/50">
						<tr>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Run</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Tenant</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Progress</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Models</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Project</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Started</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Completed</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each evalRuns as run}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
								<td class="px-3 py-2">
									<div class="font-medium text-slate-900 dark:text-white">{run.name}</div>
									<div class="font-mono text-xs text-slate-500">{run._id}</div>
								</td>
								<td class="px-3 py-2">
									<a
										href="/app/admin/tenants/{run.organizationId}"
										class="text-brand-600 dark:text-brand-400 hover:underline"
									>
										{orgLink(run.organizationId, run.organizationName)}
									</a>
								</td>
								<td class="px-3 py-2"><StatusBadge status={run.status} /></td>
								<td class="px-3 py-2">{fmtProgressPct(run.progress)}</td>
								<td class="px-3 py-2">{run.modelCount}</td>
								<td class="px-3 py-2 text-xs">
									{#if run.projectId}
										<a
											href="/app/projects/{run.projectId}"
											class="text-brand-600 dark:text-brand-400 hover:underline font-mono"
										>
											{run.projectId.slice(0, 8)}…
										</a>
									{:else}
										—
									{/if}
								</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(run.startedAt ?? run.createdAt)}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(run.completedAt)}</td>
								<td class="px-3 py-2">
									<button
										type="button"
										onclick={() => openEvalDetail(run._id)}
										class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
									>
										View
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>{evalOffset + 1}–{Math.min(evalOffset + LIMIT, evalTotal)} of {evalTotal}</span>
				<div class="flex gap-2">
					<button type="button" disabled={evalOffset === 0 || loading} onclick={() => (evalOffset = Math.max(0, evalOffset - LIMIT))} class="rounded border px-2 py-1 disabled:opacity-50">Previous</button>
					<button type="button" disabled={evalOffset + LIMIT >= evalTotal || loading} onclick={() => (evalOffset += LIMIT)} class="rounded border px-2 py-1 disabled:opacity-50">Next</button>
				</div>
			</div>
		{/if}
	{:else if tab === "synthesis"}
		{#if loading && synthesisJobs.length === 0}
			<p class="text-sm text-slate-500">Loading synthesis jobs…</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/50">
						<tr>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Tenant</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Mode</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Samples</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Credits</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Created</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each synthesisJobs as job}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
								<td class="px-3 py-2 font-mono text-xs">{job._id}</td>
								<td class="px-3 py-2">
									<a href="/app/admin/tenants/{job.organizationId}" class="text-brand-600 dark:text-brand-400 hover:underline">
										{orgLink(job.organizationId, job.organizationName)}
									</a>
								</td>
								<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
								<td class="px-3 py-2">{job.mode}</td>
								<td class="px-3 py-2">{job.draftSampleCount}</td>
								<td class="px-3 py-2">{job.creditsCharged}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
								<td class="px-3 py-2">
									<button
										type="button"
										onclick={() => openSynthesisDetail(job._id)}
										class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
									>
										View
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>{synthesisOffset + 1}–{Math.min(synthesisOffset + LIMIT, synthesisTotal)} of {synthesisTotal}</span>
				<div class="flex gap-2">
					<button type="button" disabled={synthesisOffset === 0 || loading} onclick={() => (synthesisOffset = Math.max(0, synthesisOffset - LIMIT))} class="rounded border px-2 py-1 disabled:opacity-50">Previous</button>
					<button type="button" disabled={synthesisOffset + LIMIT >= synthesisTotal || loading} onclick={() => (synthesisOffset += LIMIT)} class="rounded border px-2 py-1 disabled:opacity-50">Next</button>
				</div>
			</div>
		{/if}
	{:else if tab === "quick-compare"}
		{#if loading && trialJobs.length === 0}
			<p class="text-sm text-slate-500">Loading trial jobs…</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/50">
						<tr>
							{@render trialSortHeader("Job", "_id")}
							{@render trialSortHeader("Tenant", "tenant")}
							{@render trialSortHeader("Status", "status")}
							{@render trialSortHeader("Category", "categoryId")}
							{@render trialSortHeader("Progress", "progress")}
							{@render trialSortHeader("Models", "modelCount")}
							{@render trialSortHeader("Credits", "creditsCharged")}
							{@render trialSortHeader("Created", "createdAt")}
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each sortedTrialJobs as job}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
								<td class="px-3 py-2 font-mono text-xs">{job._id}</td>
								<td class="px-3 py-2">
									<a href="/app/admin/tenants/{job.organizationId}" class="text-brand-600 dark:text-brand-400 hover:underline">
										{orgLink(job.organizationId, job.organizationName)}
									</a>
								</td>
								<td class="px-3 py-2" title={job.status === "completed(partial)" ? (job.errorMessage ?? undefined) : undefined}>
									<StatusBadge status={job.status} />
								</td>
								<td class="px-3 py-2">{job.categoryId}</td>
								<td class="px-3 py-2">{fmtProgressPct(job.progress)}</td>
								<td class="px-3 py-2">{job.modelCount}</td>
								<td class="px-3 py-2">{job.creditsCharged}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
								<td class="px-3 py-2">
									<button
										type="button"
										onclick={() => openQuickCompareDetail(job._id)}
										class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
									>
										View
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>{trialOffset + 1}–{Math.min(trialOffset + LIMIT, trialTotal)} of {trialTotal}</span>
				<div class="flex gap-2">
					<button type="button" disabled={trialOffset === 0 || loading} onclick={() => (trialOffset = Math.max(0, trialOffset - LIMIT))} class="rounded border px-2 py-1 disabled:opacity-50">Previous</button>
					<button type="button" disabled={trialOffset + LIMIT >= trialTotal || loading} onclick={() => (trialOffset += LIMIT)} class="rounded border px-2 py-1 disabled:opacity-50">Next</button>
				</div>
			</div>
		{/if}
	{:else}
		{#if loading && queueJobs.length === 0}
			<p class="text-sm text-slate-500">Loading queued jobs…</p>
		{:else}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Jobs the workers run, newest first. Finished jobs are kept for 7 days. To cancel one, open its run.
			</p>
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/50">
						<tr>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Type</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Attempts</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Worker</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Last error</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Queued</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Run</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each queueJobs as job (job.jobId)}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
								<td class="px-3 py-2 font-mono text-xs">{job.jobId}</td>
								<td class="px-3 py-2 font-mono text-xs">{job.type}</td>
								<td class="px-3 py-2">
									<StatusBadge status={job.status} />
									{#if job.cancelRequested && job.status === "running"}
										<span class="ml-1 text-xs text-amber-700 dark:text-amber-400">cancelling</span>
									{/if}
								</td>
								<td class="px-3 py-2">{job.attempts} of {job.maxAttempts}</td>
								<td class="px-3 py-2 font-mono text-xs">{job.leaseOwner ?? "—"}</td>
								<td class="px-3 py-2 text-xs max-w-xs truncate" title={job.lastError ?? undefined}>{job.lastError ?? "—"}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
								<td class="px-3 py-2">
									{#if job.target}
										<button type="button" onclick={() => openQueueTarget(job)} class="text-brand-600 dark:text-brand-400 hover:underline text-sm">
											View
										</button>
									{:else}
										—
									{/if}
								</td>
							</tr>
						{:else}
							<tr><td colspan="8" class="px-3 py-4 text-slate-500">No jobs match.</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>{queueTotal === 0 ? 0 : queueOffset + 1}–{Math.min(queueOffset + LIMIT, queueTotal)} of {queueTotal}</span>
				<div class="flex gap-2">
					<button type="button" disabled={queueOffset === 0 || loading} onclick={() => (queueOffset = Math.max(0, queueOffset - LIMIT))} class="rounded border px-2 py-1 disabled:opacity-50">Previous</button>
					<button type="button" disabled={queueOffset + LIMIT >= queueTotal || loading} onclick={() => (queueOffset += LIMIT)} class="rounded border px-2 py-1 disabled:opacity-50">Next</button>
				</div>
			</div>
		{/if}
	{/if}
</div>

{#if detailOpen}
	<div class="fixed inset-0 z-50 flex">
		<button type="button" class="absolute inset-0 bg-black/40" aria-label="Close detail" onclick={() => (detailOpen = false)}></button>
		<aside class="relative ml-auto flex h-full w-full max-w-2xl flex-col bg-white dark:bg-gray-900 shadow-xl">
			<div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-700 px-4 py-3">
				<h2 class="text-sm font-semibold truncate">{detailTitle}</h2>
				<div class="flex items-center gap-2">
					{#if detailData}
						{@const cp = detailData.controlPlane as Record<string, unknown> | undefined}
						{@const status = String(cp?.status ?? "")}
						{#if canCancel(status)}
							<button type="button" disabled={cancelBusy} onclick={cancelDetailJob} class="btn btn--danger btn--sm">
								Cancel job
							</button>
						{/if}
						{#if (detailKind === "eval") && cp}
							{@const benchmarkLink = benchmarkHref(cp)}
							{#if benchmarkLink}
								<a href={benchmarkLink} class="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 dark:border-gray-600 dark:hover:bg-gray-800">
									Open benchmark
								</a>
							{/if}
							<button type="button" onclick={copySupportSummary} class="btn btn--secondary btn--sm">
								{summaryCopied ? "Copied" : "Copy summary"}
							</button>
							{#if detailKind === "eval"}
								<button aria-busy={rerunBusy} type="button" disabled={rerunBusy} onclick={rerunDetail} class="btn btn--primary btn--sm">
									{rerunBusy ? "Starting…" : "Start new run"}
								</button>
							{/if}
						{/if}
					{/if}
					<button type="button" onclick={() => (detailOpen = false)} class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800">Close</button>
				</div>
			</div>
			<div class="flex-1 overflow-y-auto p-4 space-y-4">
				{#if detailLoading}
					<p class="text-sm text-slate-500">Loading detail…</p>
				{:else if detailData}
					{#if detailKind === "eval"}
						<EvalRunDetailPanel data={detailData} onOpenJson={openJsonModal} />
					{:else if detailKind === "trial"}
						<QuickCompareDetailPanel data={detailData} onOpenJson={openJsonModal} />
					{:else}
						<SynthesisDetailPanel data={detailData} onOpenJson={openJsonModal} />
					{/if}
				{/if}
			</div>
		</aside>
	</div>
{/if}

<JsonDetailModal
	open={jsonModalOpen}
	title={jsonModalTitle}
	data={jsonModalData}
	onClose={closeJsonModal}
/>
