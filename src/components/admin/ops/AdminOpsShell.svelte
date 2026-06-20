<script lang="ts">
	import StatusBadge from "./StatusBadge.svelte";
	import JsonBlock from "./JsonBlock.svelte";

	type Tab = "overview" | "evals" | "synthesis" | "execution-plane";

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
		createdAt: string;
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

	interface EpJobRow {
		job_id: string;
		status: string;
		organization_id?: string;
		progress?: number;
		scenario_name?: string;
		mode?: string;
		started_at?: string;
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

	let tab = $state<Tab>("overview");
	let loading = $state(false);
	let error = $state<string | null>(null);

	let orgs = $state<OrgOption[]>([]);
	let filterOrgId = $state("");
	let filterStatus = $state("");
	let search = $state("");

	let overview = $state<Record<string, unknown> | null>(null);
	let evalRuns = $state<EvalRunRow[]>([]);
	let evalTotal = $state(0);
	let evalOffset = $state(0);

	let synthesisJobs = $state<SynthesisRow[]>([]);
	let synthesisTotal = $state(0);
	let synthesisOffset = $state(0);

	let epEvals = $state<EpJobRow[]>([]);
	let epSynthesis = $state<EpJobRow[]>([]);
	let epOverview = $state<Record<string, unknown> | null>(null);
	let epError = $state<string | null>(null);

	let detailOpen = $state(false);
	let detailLoading = $state(false);
	let detailTitle = $state("");
	let detailData = $state<Record<string, unknown> | null>(null);
	let detailKind = $state<"eval" | "synthesis" | "ep-eval" | "ep-synthesis">("eval");
	let detailId = $state("");
	let cancelBusy = $state(false);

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

	async function fetchExecutionPlaneJobs() {
		loading = true;
		error = null;
		epError = null;
		try {
			const res = await fetch("/api/admin/ops/execution-plane/jobs", { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as {
				evals: EpJobRow[];
				synthesis: EpJobRow[];
				overview: Record<string, unknown> | null;
				error?: string;
			};
			epEvals = data.evals ?? [];
			epSynthesis = data.synthesis ?? [];
			epOverview = data.overview;
			epError = data.error ?? null;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load execution plane jobs";
		} finally {
			loading = false;
		}
	}

	function refreshActiveTab() {
		if (tab === "overview") void fetchOverview();
		else if (tab === "evals") void fetchEvalRuns();
		else if (tab === "synthesis") void fetchSynthesisJobs();
		else void fetchExecutionPlaneJobs();
	}

	async function openEvalDetail(runId: string, kind: "eval" | "ep-eval" = "eval") {
		detailKind = kind;
		detailId = runId;
		detailTitle = `Eval run ${runId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		try {
			const path =
				kind === "ep-eval"
					? `/api/admin/ops/execution-plane/evals/${runId}`
					: `/api/admin/ops/eval-runs/${runId}`;
			const res = await fetch(path, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	async function openSynthesisDetail(jobId: string, kind: "synthesis" | "ep-synthesis" = "synthesis") {
		detailKind = kind;
		detailId = jobId;
		detailTitle = `Synthesis job ${jobId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		try {
			const path =
				kind === "ep-synthesis"
					? `/api/admin/ops/execution-plane/synthesis/${jobId}`
					: `/api/admin/ops/synthesis-jobs/${jobId}`;
			const res = await fetch(path, { credentials: "include" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	async function cancelDetailJob() {
		if (!detailId) return;
		cancelBusy = true;
		try {
			const path =
				detailKind === "eval" || detailKind === "ep-eval"
					? `/api/admin/ops/eval-runs/${detailId}?action=cancel`
					: `/api/admin/ops/synthesis-jobs/${detailId}?action=cancel`;
			const res = await fetch(path, { method: "POST", credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			refreshActiveTab();
			if (detailKind === "eval" || detailKind === "ep-eval") await openEvalDetail(detailId);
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

	$effect(() => {
		fetchOrgs();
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
		} else {
			fetchExecutionPlaneJobs();
		}
	});
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<nav class="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-gray-700 p-1 bg-slate-50 dark:bg-gray-900/50">
			{#each [
				{ id: "overview", label: "Overview" },
				{ id: "evals", label: "Eval runs" },
				{ id: "synthesis", label: "Synthesis" },
				{ id: "execution-plane", label: "Execution plane" },
			] as item}
				<button
					type="button"
					onclick={() => (tab = item.id as Tab)}
					class:list={[
						"rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
						tab === item.id
							? "bg-white dark:bg-gray-800 text-brand-700 dark:text-brand-300 shadow-sm"
							: "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white",
					]}
				>
					{item.label}
				</button>
			{/each}
		</nav>
		<button
			type="button"
			onclick={refreshActiveTab}
			disabled={loading}
			class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-gray-800 disabled:opacity-50"
		>
			Refresh
		</button>
	</div>

	{#if tab !== "overview" && tab !== "execution-plane"}
		<div class="flex flex-wrap items-end gap-3">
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
			<div>
				<label for="ops-status" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Status</label>
				<select
					id="ops-status"
					bind:value={filterStatus}
					class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				>
					<option value="">All statuses</option>
					{#each tab === "evals" ? EVAL_STATUSES : SYNTH_STATUSES as s}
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
			{@const ep = overview.executionPlane as Record<string, unknown>}
			{@const cp = overview.controlPlane as Record<string, unknown>}
			<div class="grid gap-4 md:grid-cols-2">
				<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Execution plane</h2>
					<dl class="grid grid-cols-2 gap-2 text-sm">
						<dt class="text-slate-500">URL</dt>
						<dd class="font-mono text-xs truncate">{String(ep.url ?? "—")}</dd>
						<dt class="text-slate-500">Reachable</dt>
						<dd><StatusBadge status={ep.reachable ? "ok" : "failed"} /></dd>
						<dt class="text-slate-500">Health</dt>
						<dd class="font-mono text-xs">{JSON.stringify(ep.healthz ?? "—")}</dd>
						<dt class="text-slate-500">Ready</dt>
						<dd class="font-mono text-xs">{JSON.stringify(ep.readyz ?? "—")}</dd>
					</dl>
					{#if ep.inMemory}
						{@const mem = ep.inMemory as Record<string, unknown>}
						<p class="text-xs text-slate-500">
							In-memory: {mem.eval_jobs_active}/{mem.eval_jobs_total} eval,
							{mem.synthesis_jobs_active}/{mem.synthesis_jobs_total} synthesis
						</p>
					{/if}
					{#if ep.error}
						<p class="text-xs text-amber-600 dark:text-amber-400">{String(ep.error)}</p>
					{/if}
				</section>
				<section class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Control plane (MongoDB)</h2>
					<dl class="grid grid-cols-2 gap-2 text-sm">
						<dt class="text-slate-500">Eval runs</dt>
						<dd>{cp.evalRunsActive} active / {cp.evalRunsTotal} total</dd>
						<dt class="text-slate-500">Synthesis jobs</dt>
						<dd>{cp.synthesisJobsActive} active / {cp.synthesisJobsTotal} total</dd>
					</dl>
					<p class="text-xs text-slate-500">
						Use Eval runs and Synthesis tabs for tenant-scoped records. Execution plane tab shows live in-memory jobs (lost on restart).
					</p>
					<a href="/app/admin/audit" class="text-sm text-brand-600 dark:text-brand-400 hover:underline">
						View tenant audit log →
					</a>
				</section>
			</div>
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
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Started</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each evalRuns as run}
							<tr
								class="hover:bg-slate-50 dark:hover:bg-gray-800/40 cursor-pointer"
								onclick={() => openEvalDetail(run._id)}
							>
								<td class="px-3 py-2">
									<div class="font-medium text-slate-900 dark:text-white">{run.name}</div>
									<div class="font-mono text-xs text-slate-500">{run._id}</div>
								</td>
								<td class="px-3 py-2">
									<a
										href="/app/admin/tenants/{run.organizationId}"
										class="text-brand-600 dark:text-brand-400 hover:underline"
										onclick={(e) => e.stopPropagation()}
									>
										{orgLink(run.organizationId, run.organizationName)}
									</a>
								</td>
								<td class="px-3 py-2"><StatusBadge status={run.status} /></td>
								<td class="px-3 py-2">{run.progress != null ? `${Math.round(run.progress * 100)}%` : "—"}</td>
								<td class="px-3 py-2">{run.modelCount}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(run.startedAt ?? run.createdAt)}</td>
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
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each synthesisJobs as job}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40 cursor-pointer" onclick={() => openSynthesisDetail(job._id)}>
								<td class="px-3 py-2 font-mono text-xs">{job._id}</td>
								<td class="px-3 py-2">
									<a href="/app/admin/tenants/{job.organizationId}" class="text-brand-600 dark:text-brand-400 hover:underline" onclick={(e) => e.stopPropagation()}>
										{orgLink(job.organizationId, job.organizationName)}
									</a>
								</td>
								<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
								<td class="px-3 py-2">{job.mode}</td>
								<td class="px-3 py-2">{job.draftSampleCount}</td>
								<td class="px-3 py-2">{job.creditsCharged}</td>
								<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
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
	{:else}
		{#if epError}
			<p class="text-sm text-amber-600 dark:text-amber-400">{epError}</p>
		{/if}
		{#if epOverview}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				In-memory registry: {epOverview.eval_jobs_active}/{epOverview.eval_jobs_total} eval,
				{epOverview.synthesis_jobs_active}/{epOverview.synthesis_jobs_total} synthesis active/total
			</p>
		{/if}
		<div class="grid gap-6 lg:grid-cols-2">
			<section>
				<h3 class="text-sm font-semibold mb-2">Eval jobs (live)</h3>
				<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
					<table class="min-w-full text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800/50">
							<tr>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job ID</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Scenario</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each epEvals as job}
								<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40 cursor-pointer" onclick={() => openEvalDetail(job.job_id, "ep-eval")}>
									<td class="px-3 py-2 font-mono text-xs">{job.job_id}</td>
									<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
									<td class="px-3 py-2 text-xs">{job.scenario_name ?? "—"}</td>
								</tr>
							{:else}
								<tr><td colspan="3" class="px-3 py-4 text-slate-500">No in-memory eval jobs.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
			<section>
				<h3 class="text-sm font-semibold mb-2">Synthesis jobs (live)</h3>
				<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
					<table class="min-w-full text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800/50">
							<tr>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job ID</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Mode</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each epSynthesis as job}
								<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40 cursor-pointer" onclick={() => openSynthesisDetail(job.job_id, "ep-synthesis")}>
									<td class="px-3 py-2 font-mono text-xs">{job.job_id}</td>
									<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
									<td class="px-3 py-2 text-xs">{job.mode ?? "—"}</td>
								</tr>
							{:else}
								<tr><td colspan="3" class="px-3 py-4 text-slate-500">No in-memory synthesis jobs.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		</div>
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
						{@const ep = detailData.executionPlane as Record<string, unknown> | undefined}
						{@const status = String(cp?.status ?? ep?.status ?? "")}
						{#if canCancel(status)}
							<button type="button" disabled={cancelBusy} onclick={cancelDetailJob} class="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50">
								Cancel job
							</button>
						{/if}
					{/if}
					<button type="button" onclick={() => (detailOpen = false)} class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800">Close</button>
				</div>
			</div>
			<div class="flex-1 overflow-y-auto p-4 space-y-4">
				{#if detailLoading}
					<p class="text-sm text-slate-500">Loading detail…</p>
				{:else if detailData}
					{#if detailData.controlPlane}
						<JsonBlock title="Control plane record" data={detailData.controlPlane} />
					{/if}
					{#if detailData.executionPlane}
						<JsonBlock title="Execution plane (live)" data={detailData.executionPlane} maxHeight="20rem" />
					{/if}
					{#if !detailData.controlPlane && !detailData.executionPlane}
						<JsonBlock title="Detail" data={detailData} />
					{/if}
				{/if}
			</div>
		</aside>
	</div>
{/if}
