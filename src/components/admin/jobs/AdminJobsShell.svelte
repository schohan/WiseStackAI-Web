<script lang="ts">
	import { onMount } from "svelte";
	import StatusBadge from "../ops/StatusBadge.svelte";
	import RegistryRefreshDetailPanel from "../ops/RegistryRefreshDetailPanel.svelte";
	import JsonDetailModal from "../ops/JsonDetailModal.svelte";

	interface Props {
		initialRunId?: string;
		initialJobId?: string;
		sourceId?: string;
		createSchedule?: boolean;
	}

	let { initialRunId = "", initialJobId = "", sourceId = "", createSchedule = false }: Props = $props();

	type Cadence = "hourly" | "daily" | "weekly";
	type Adapter = "openrouter" | "openai-compatible" | "anthropic" | "artificial-analysis";

	interface JobRow {
		id: string;
		name: string;
		type: string;
		enabled: boolean;
		schedule: {
			cadence: Cadence;
			minuteUtc: number;
			hourUtc: number;
			weekdayUtc: number;
		};
		scheduleLabel: string;
		providerConnectionIds: string[];
		nextRunAt: string;
		lastRunAt: string | null;
		lastError: string | null;
		activeRun: boolean;
	}

	interface ProviderSource {
		id: string;
		name: string;
		adapter: Adapter;
		status: "active" | "inactive";
		apiKeyConfigured: boolean;
		secretKeyConfigured: boolean;
		credentialSource: "database" | "environment" | "missing";
	}

	interface RunRow {
		_id: string;
		status: string;
		trigger: string;
		sourceNames?: string[];
		sources: string[];
		progress: number;
		totalFetched: number;
		createdAt: string;
	}

	const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

	let jobs = $state<JobRow[]>([]);
	let sources = $state<ProviderSource[]>([]);
	let loading = $state(true);
	let sourcesLoading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let saving = $state(false);
	let formOpen = $state(false);
	let editingId = $state<string | null>(null);

	let name = $state("");
	let enabled = $state(true);
	let cadence = $state<Cadence>("daily");
	let hourUtc = $state(2);
	let minuteUtc = $state(0);
	let weekdayUtc = $state("1");
	let selectedIds = $state<string[]>([]);

	let selectedJobId = $state("");
	let runs = $state<RunRow[]>([]);
	let runsLoading = $state(false);

	let detailOpen = $state(false);
	let detailLoading = $state(false);
	let detailTitle = $state("");
	let detailData = $state<Record<string, unknown> | null>(null);
	let detailId = $state("");
	let cancelBusy = $state(false);
	let jsonModalOpen = $state(false);
	let jsonModalTitle = $state("");
	let jsonModalData = $state<unknown>(null);

	const selectedJob = $derived(jobs.find((job) => job.id === selectedJobId) ?? null);

	function hasStoredKey(row: ProviderSource): boolean {
		return row.apiKeyConfigured || row.secretKeyConfigured;
	}

	function canRefresh(row: ProviderSource): boolean {
		if (row.status !== "active") return false;
		if (row.adapter === "artificial-analysis") {
			return hasStoredKey(row) || row.credentialSource === "environment";
		}
		return hasStoredKey(row);
	}

	function fmtTime(value: string | null | undefined): string {
		if (!value) return "—";
		return new Date(value).toLocaleString();
	}

	function typeLabel(type: string): string {
		if (type === "registry_refresh") return "Registry refresh";
		return type;
	}

	function sourceLabel(run: RunRow): string {
		if (run.sourceNames?.length) return run.sourceNames.join(", ");
		return run.sources.join(", ") || "—";
	}

	function setRunInUrl(runId: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (runId) url.searchParams.set("runId", runId);
		else url.searchParams.delete("runId");
		history.replaceState(null, "", url);
	}

	function resetForm() {
		editingId = null;
		name = "";
		enabled = true;
		cadence = "daily";
		hourUtc = 2;
		minuteUtc = 0;
		weekdayUtc = 1;
		selectedIds = [];
	}

	function openCreate() {
		resetForm();
		formOpen = true;
		error = null;
		notice = null;
	}

	function openEdit(job: JobRow) {
		editingId = job.id;
		name = job.name;
		enabled = job.enabled;
		cadence = job.schedule.cadence;
		hourUtc = job.schedule.hourUtc;
		minuteUtc = job.schedule.minuteUtc;
		weekdayUtc = String(job.schedule.weekdayUtc);
		selectedIds = [...job.providerConnectionIds];
		formOpen = true;
		error = null;
		notice = null;
	}

	function toggleSource(id: string) {
		selectedIds = selectedIds.includes(id)
			? selectedIds.filter((item) => item !== id)
			: [...selectedIds, id];
	}

	function payload() {
		return {
			name,
			type: "registry_refresh",
			enabled,
			schedule: {
				cadence,
				minuteUtc: Number(minuteUtc),
				hourUtc: cadence === "hourly" ? 0 : Number(hourUtc),
				weekdayUtc: cadence === "weekly" ? Number(weekdayUtc) : 0,
			},
			providerConnectionIds: selectedIds,
		};
	}

	async function loadJobs() {
		loading = true;
		try {
			const res = await fetch("/api/admin/jobs", { credentials: "include" });
			const body = (await res.json().catch(() => ({}))) as { jobs?: JobRow[]; error?: string };
			if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
			jobs = body.jobs ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load jobs";
		} finally {
			loading = false;
		}
	}

	async function loadSources() {
		sourcesLoading = true;
		try {
			const res = await fetch("/api/admin/provider-connections", { credentials: "include" });
			const body = (await res.json().catch(() => ({}))) as { connections?: ProviderSource[]; error?: string };
			if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
			sources = body.connections ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load provider sources";
		} finally {
			sourcesLoading = false;
		}
	}

	async function loadRuns(jobId: string) {
		selectedJobId = jobId;
		runsLoading = true;
		try {
			const path = jobId
				? `/api/admin/jobs/${jobId}/runs`
				: `/api/admin/ops/registry-refresh-jobs?sourceId=${encodeURIComponent(sourceId)}`;
			const res = await fetch(path, { credentials: "include" });
			const body = (await res.json().catch(() => ({}))) as { runs?: RunRow[]; jobs?: RunRow[]; error?: string };
			if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
			runs = body.runs ?? body.jobs ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load runs";
			runs = [];
		} finally {
			runsLoading = false;
		}
	}

	async function saveJob() {
		saving = true;
		error = null;
		notice = null;
		try {
			const res = await fetch(editingId ? `/api/admin/jobs/${editingId}` : "/api/admin/jobs", {
				method: editingId ? "PATCH" : "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload()),
			});
			const body = (await res.json().catch(() => ({}))) as { error?: string; job?: JobRow };
			if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
			notice = editingId ? "Job updated." : "Job created.";
			formOpen = false;
			resetForm();
			await loadJobs();
			if (body.job) await loadRuns(body.job.id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save job";
		} finally {
			saving = false;
		}
	}

	async function setEnabled(job: JobRow, next: boolean) {
		error = null;
		notice = null;
		const res = await fetch(`/api/admin/jobs/${job.id}`, {
			method: "PATCH",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				name: job.name,
				type: job.type,
				enabled: next,
				schedule: job.schedule,
				providerConnectionIds: job.providerConnectionIds,
			}),
		});
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		if (!res.ok) {
			error = body.error ?? "Could not update the job";
			return;
		}
		notice = next ? "Job enabled." : "Job paused.";
		await loadJobs();
	}

	async function removeJob(job: JobRow) {
		if (!confirm(`Delete “${job.name}”? Past runs stay in history.`)) return;
		error = null;
		notice = null;
		const res = await fetch(`/api/admin/jobs/${job.id}`, {
			method: "DELETE",
			credentials: "include",
		});
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		if (!res.ok) {
			error = body.error ?? "Could not delete the job";
			return;
		}
		if (selectedJobId === job.id) {
			selectedJobId = "";
			runs = [];
		}
		notice = "Job deleted.";
		await loadJobs();
	}

	async function runNow(job: JobRow) {
		error = null;
		notice = null;
		const res = await fetch(`/api/admin/jobs/${job.id}/run`, {
			method: "POST",
			credentials: "include",
		});
		const body = (await res.json().catch(() => ({}))) as { error?: string; run?: { id: string } };
		if (!res.ok) {
			error = body.error ?? "Could not start the job";
			return;
		}
		notice = "Run started.";
		await loadJobs();
		await loadRuns(job.id);
		if (body.run?.id) await openDetail(body.run.id);
	}

	async function openDetail(runId: string) {
		detailId = runId;
		detailTitle = `Registry refresh ${runId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		setRunInUrl(runId);
		await refreshRunDetail(runId);
	}

	async function refreshRunDetail(runId: string) {
		try {
			const res = await fetch(`/api/admin/ops/registry-refresh-jobs/${runId}`, {
				credentials: "include",
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as Record<string, unknown>;
			if (detailId === runId && detailOpen) detailData = data;
		} catch (err) {
			if (detailId === runId && detailOpen) {
				detailData = { error: err instanceof Error ? err.message : "Failed to load run" };
			}
		} finally {
			if (detailId === runId) detailLoading = false;
		}
	}

	$effect(() => {
		const status = (detailData?.controlPlane as { status?: string } | undefined)?.status;
		if (!detailOpen || (status !== "queued" && status !== "running")) return;
		const runId = detailId;
		const timer = window.setTimeout(() => void refreshRunDetail(runId), 2500);
		return () => window.clearTimeout(timer);
	});

	function closeDetail() {
		detailOpen = false;
		setRunInUrl(null);
	}

	async function cancelRun() {
		if (!detailId) return;
		cancelBusy = true;
		try {
			const res = await fetch(
				`/api/admin/ops/registry-refresh-jobs/${detailId}?action=cancel`,
				{ method: "POST", credentials: "include" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			if (selectedJobId) await loadRuns(selectedJobId);
			await loadJobs();
			await openDetail(detailId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			cancelBusy = false;
		}
	}

	function openJsonModal(title: string, data: unknown) {
		jsonModalTitle = title;
		jsonModalData = data;
		jsonModalOpen = true;
	}

	onMount(() => {
		void loadSources();
		void loadJobs().then(() => {
			if (initialJobId) void loadRuns(initialJobId);
		});
		if (sourceId && !initialJobId) void loadRuns("");
		if (sourceId && createSchedule) {
			openCreate();
			selectedIds = [sourceId];
		}
		if (initialRunId) void openDetail(initialRunId);
	});
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Registry refresh is the first job type. Pick provider sources and a UTC schedule.
			<a href="/app/admin/providers" class="text-brand-600 dark:text-brand-400 hover:underline">Provider sources</a>
			are managed separately.
		</p>
		<button
			type="button"
			onclick={openCreate}
			class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
		>
			New job
		</button>
	</div>

	{#if notice}
		<p class="text-sm text-green-700 dark:text-green-400">{notice}</p>
	{/if}
	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	{#if formOpen}
		<form
			class="space-y-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4"
			onsubmit={(event) => {
				event.preventDefault();
				void saveJob();
			}}
		>
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
				{editingId ? "Edit job" : "Create job"}
			</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
					Name
					<input
						class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
						bind:value={name}
						required
						maxlength="80"
					/>
				</label>
				<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
					Type
					<select
						class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
						disabled
					>
						<option value="registry_refresh">Registry refresh</option>
					</select>
				</label>
			</div>

			<fieldset class="space-y-3">
				<legend class="text-xs font-medium text-slate-500 dark:text-slate-400">Schedule (UTC)</legend>
				<div class="grid gap-3 sm:grid-cols-4">
					<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
						Cadence
						<select
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
							bind:value={cadence}
						>
							<option value="hourly">Hourly</option>
							<option value="daily">Daily</option>
							<option value="weekly">Weekly</option>
						</select>
					</label>
					{#if cadence === "weekly"}
						<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
							Weekday
							<select
								class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
								bind:value={weekdayUtc}
							>
								{#each WEEKDAYS as label, index}
									<option value={String(index)}>{label}</option>
								{/each}
							</select>
						</label>
					{/if}
					{#if cadence !== "hourly"}
						<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
							Hour
							<input
								type="number"
								min="0"
								max="23"
								class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
								bind:value={hourUtc}
								required
							/>
						</label>
					{/if}
					<label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
						Minute
						<input
							type="number"
							min="0"
							max="59"
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
							bind:value={minuteUtc}
							required
						/>
					</label>
				</div>
			</fieldset>

			<fieldset class="space-y-2">
				<legend class="text-xs font-medium text-slate-500 dark:text-slate-400">Provider sources</legend>
				{#if sourcesLoading}
					<p class="text-sm text-slate-500">Loading provider sources…</p>
				{:else if sources.length === 0}
					<p class="text-sm text-slate-500">
						No provider sources yet.
						<a href="/app/admin/providers" class="text-brand-600 dark:text-brand-400 hover:underline">Add one first.</a>
					</p>
				{:else}
					<ul class="divide-y divide-slate-100 dark:divide-gray-800 rounded-md border border-slate-200 dark:border-gray-700">
						{#each sources as row (row.id)}
							<li class="flex items-center gap-3 px-3 py-2 text-sm">
								<input
									type="checkbox"
									checked={selectedIds.includes(row.id)}
									disabled={!canRefresh(row) && !selectedIds.includes(row.id)}
									aria-label={`Select ${row.name}`}
									onchange={() => toggleSource(row.id)}
								/>
								<span class="text-slate-900 dark:text-white">{row.name}</span>
								<span class="text-xs text-slate-500">{row.adapter}{row.status === "inactive" ? " · inactive" : ""}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</fieldset>

			<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
				<input type="checkbox" bind:checked={enabled} />
				Enabled
			</label>

			<div class="flex gap-2">
				<button
					type="submit"
					disabled={saving || selectedIds.length === 0}
					class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
				>
					{saving ? "Saving…" : editingId ? "Save job" : "Create job"}
				</button>
				<button
					type="button"
					onclick={() => (formOpen = false)}
					class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-2 text-sm"
				>
					Cancel
				</button>
			</div>
		</form>
	{/if}

	{#if loading && jobs.length === 0}
		<p class="text-sm text-slate-500">Loading jobs…</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/50">
					<tr>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Name</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Type</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Schedule</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Enabled</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Last run</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Next run</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Actions</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
					{#each jobs as job (job.id)}
						<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
							<td class="px-3 py-2">
								<button type="button" class="font-medium text-slate-900 dark:text-white hover:underline" onclick={() => loadRuns(job.id)}>
									{job.name}
								</button>
								{#if job.lastError}
									<p class="text-xs text-red-600 dark:text-red-400">{job.lastError}</p>
								{/if}
							</td>
							<td class="px-3 py-2">{typeLabel(job.type)}</td>
							<td class="px-3 py-2 text-xs">{job.scheduleLabel}</td>
							<td class="px-3 py-2">{job.enabled ? "Yes" : "Paused"}{job.activeRun ? " · running" : ""}</td>
							<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.lastRunAt)}</td>
							<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.nextRunAt)}</td>
							<td class="px-3 py-2">
								<div class="flex flex-wrap gap-2">
									<button type="button" class="text-brand-600 dark:text-brand-400 hover:underline" onclick={() => runNow(job)}>Run now</button>
									<button type="button" class="text-brand-600 dark:text-brand-400 hover:underline" onclick={() => openEdit(job)}>Edit</button>
									<button type="button" class="text-slate-600 dark:text-slate-300 hover:underline" onclick={() => setEnabled(job, !job.enabled)}>
										{job.enabled ? "Pause" : "Enable"}
									</button>
									<button type="button" class="text-red-600 dark:text-red-400 hover:underline" onclick={() => removeJob(job)}>Delete</button>
								</div>
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="7" class="px-3 py-4 text-slate-500">No jobs yet.</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	{#if selectedJob || sourceId}
		<section class="space-y-3">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Runs for {selectedJob?.name ?? sources.find((source) => source.id === sourceId)?.name ?? "selected source"}</h2>
			{#if runsLoading && runs.length === 0}
				<p class="text-sm text-slate-500">Loading runs…</p>
			{:else}
				<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
					<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800/50">
							<tr>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Run</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Trigger</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Sources</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Created</th>
								<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each runs as run (run._id)}
								<tr>
									<td class="px-3 py-2 font-mono text-xs">{run._id}</td>
									<td class="px-3 py-2"><StatusBadge status={run.status} /></td>
									<td class="px-3 py-2">{run.trigger}</td>
									<td class="px-3 py-2 text-xs">{sourceLabel(run)}</td>
									<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(run.createdAt)}</td>
									<td class="px-3 py-2">
										<button type="button" class="text-brand-600 dark:text-brand-400 hover:underline" onclick={() => openDetail(run._id)}>
											View
										</button>
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="6" class="px-3 py-4 text-slate-500">No runs yet.</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>
	{/if}
</div>

{#if detailOpen}
	<div class="fixed inset-0 z-50 flex">
		<button type="button" class="absolute inset-0 bg-black/40" aria-label="Close detail" onclick={closeDetail}></button>
		<aside class="relative ml-auto flex h-full w-full max-w-4xl flex-col bg-white dark:bg-gray-900 shadow-xl">
			<div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-700 px-4 py-3">
				<h2 class="text-sm font-semibold truncate">{detailTitle}</h2>
				<div class="flex items-center gap-2">
					{#if detailData}
						{@const cp = detailData.controlPlane as Record<string, unknown> | undefined}
						{@const status = String(cp?.status ?? "")}
						{#if status === "queued" || status === "running"}
							<button
								type="button"
								disabled={cancelBusy}
								onclick={cancelRun}
								class="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50"
							>
								Cancel run
							</button>
						{/if}
					{/if}
					<button type="button" class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800" onclick={closeDetail}>
						Close
					</button>
				</div>
			</div>
			<div class="flex-1 overflow-y-auto p-4">
				{#if detailLoading}
					<p class="text-sm text-slate-500">Loading detail…</p>
				{:else if detailData}
					<RegistryRefreshDetailPanel data={detailData} onOpenJson={openJsonModal} />
				{/if}
			</div>
		</aside>
	</div>
{/if}

<JsonDetailModal
	open={jsonModalOpen}
	title={jsonModalTitle}
	data={jsonModalData}
	onClose={() => (jsonModalOpen = false)}
/>
