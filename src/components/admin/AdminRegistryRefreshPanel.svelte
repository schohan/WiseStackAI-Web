<script lang="ts">
	import { onMount } from "svelte";
	import StatusBadge from "./ops/StatusBadge.svelte";
	import RegistryRefreshDetailPanel from "./ops/RegistryRefreshDetailPanel.svelte";
	import JsonDetailModal from "./ops/JsonDetailModal.svelte";

	interface Props {
		initialJobId?: string;
	}

	let { initialJobId = "" }: Props = $props();

	type Adapter = "openrouter" | "openai-compatible" | "anthropic" | "artificial-analysis";

	interface ProviderSource {
		id: string;
		name: string;
		slug: string;
		adapter: Adapter;
		catalogProviderSlug: string | null;
		status: "active" | "inactive";
		apiKeyConfigured: boolean;
		secretKeyConfigured: boolean;
		credentialSource: "database" | "environment" | "missing";
		lastRefreshAt: string | null;
	}

	interface RegistryRefreshRow {
		_id: string;
		status: string;
		trigger: string;
		sources: string[];
		sourceNames?: string[];
		progress: number;
		currentStep: string | null;
		modelsCreated: number;
		modelsUpdated: number;
		totalFetched: number;
		errorMessage: string | null;
		createdAt: string;
		completedAt: string | null;
	}

	const LIMIT = 25;
	const REGISTRY_REFRESH_STATUSES = ["queued", "running", "completed", "failed", "cancelled"];

	let loading = $state(false);
	let error = $state<string | null>(null);
	let jobs = $state<RegistryRefreshRow[]>([]);
	let total = $state(0);
	let offset = $state(0);
	let statusFilter = $state("");
	let createdFrom = $state("");
	let createdTo = $state("");
	let triggerBusy = $state(false);
	let triggerMessage = $state<string | null>(null);
	let sources = $state<ProviderSource[]>([]);
	let sourcesLoading = $state(true);
	let selectedIds = $state<string[]>([]);
	let formOpen = $state(false);
	let saving = $state(false);
	let name = $state("");
	let slug = $state("");
	let adapter = $state<Adapter>("openai-compatible");
	let catalogProviderSlug = $state("");
	let apiBaseUrl = $state("");
	let modelsUrl = $state("");
	let apiKey = $state("");
	let slugTouched = $state(false);

	const adapters: Array<{ id: Adapter; label: string }> = [
		{ id: "openrouter", label: "OpenRouter" },
		{ id: "openai-compatible", label: "OpenAI-compatible" },
		{ id: "anthropic", label: "Anthropic" },
		{ id: "artificial-analysis", label: "Artificial Analysis" },
	];
	const aggregate = $derived(adapter === "openrouter" || adapter === "artificial-analysis");
	const refreshable = $derived(sources.filter((row) => canRefresh(row)));
	const allRefreshableSelected = $derived(
		refreshable.length > 0 && refreshable.every((row) => selectedIds.includes(row.id)),
	);

	let detailOpen = $state(false);
	let detailLoading = $state(false);
	let detailTitle = $state("");
	let detailData = $state<Record<string, unknown> | null>(null);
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

	function fmtProgressPct(progress: number | null): string {
		if (progress == null) return "—";
		return `${Math.round(progress * 100)}%`;
	}

	function fmtTime(value: string | null | undefined): string {
		if (!value) return "—";
		return new Date(value).toLocaleString();
	}

	function canCancel(status: string): boolean {
		return ["queued", "running"].includes(status);
	}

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

	function keyLabel(row: ProviderSource): string {
		if (hasStoredKey(row)) return "Stored key";
		if (row.adapter === "artificial-analysis" && row.credentialSource === "environment") {
			return "Environment fallback";
		}
		return "No stored key";
	}

	function sourceKind(row: ProviderSource): string {
		if (row.adapter === "openrouter") return "OpenRouter catalog";
		if (row.adapter === "artificial-analysis") return "Benchmark enrichment";
		if (row.adapter === "anthropic") return "Direct · Anthropic";
		return "Direct · OpenAI-compatible";
	}

	function sourceHint(row: ProviderSource): string {
		if (row.adapter === "openrouter") {
			return "One source. A refresh loads every provider and model OpenRouter lists.";
		}
		if (row.adapter === "artificial-analysis") {
			return "Enriches staged models with benchmark data.";
		}
		const slug = row.catalogProviderSlug ? ` · ${row.catalogProviderSlug}` : "";
		return `Host that OpenRouter does not cover${slug}.`;
	}

	function sourceLabel(job: RegistryRefreshRow): string {
		if (job.sourceNames?.length) return job.sourceNames.join(", ");
		return job.sources?.join(", ") || "—";
	}

	function slugify(value: string): string {
		return value
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 64);
	}

	function resetForm() {
		name = "";
		slug = "";
		adapter = "openai-compatible";
		catalogProviderSlug = "";
		apiBaseUrl = "";
		modelsUrl = "";
		apiKey = "";
		slugTouched = false;
	}

	function toggleSelected(id: string) {
		selectedIds = selectedIds.includes(id)
			? selectedIds.filter((item) => item !== id)
			: [...selectedIds, id];
	}

	function toggleAllRefreshable() {
		selectedIds = allRefreshableSelected ? [] : refreshable.map((row) => row.id);
	}

	function setJobIdInUrl(jobId: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (jobId) url.searchParams.set("jobId", jobId);
		else url.searchParams.delete("jobId");
		history.replaceState(null, "", url);
	}

	async function fetchJobs() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(offset),
			});
			if (statusFilter) params.set("status", statusFilter);
			if (createdFrom) params.set("createdFrom", createdFrom);
			if (createdTo) params.set("createdTo", createdTo);
			const res = await fetch(`/api/admin/ops/registry-refresh-jobs?${params}`, {
				credentials: "include",
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { jobs: RegistryRefreshRow[]; total: number };
			jobs = data.jobs;
			total = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load registry refresh jobs";
		} finally {
			loading = false;
		}
	}

	async function loadSources() {
		sourcesLoading = true;
		try {
			const res = await fetch("/api/admin/provider-connections", { credentials: "include" });
			const data = (await res.json().catch(() => ({}))) as { connections?: ProviderSource[]; error?: string };
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			sources = data.connections ?? [];
			const ids = new Set(sources.map((row) => row.id));
			selectedIds = selectedIds.filter((id) => ids.has(id));
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load provider sources";
		} finally {
			sourcesLoading = false;
		}
	}

	async function triggerRegistryRefresh(body: { connectionIds?: string[]; all?: boolean }) {
		triggerBusy = true;
		triggerMessage = null;
		error = null;
		try {
			const res = await fetch("/api/admin/ops/registry-refresh-jobs", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, string>;
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			const count = body.connectionIds?.length ?? 0;
			triggerMessage = body.all || count > 1
				? `Refresh started for ${body.all ? "every" : count} provider source${count === 1 ? "" : "s"}.`
				: "Registry refresh job started.";
			await Promise.all([fetchJobs(), loadSources()]);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start registry refresh";
		} finally {
			triggerBusy = false;
		}
	}

	function refreshSelected() {
		const ids = selectedIds.filter((id) => sources.some((row) => row.id === id && canRefresh(row)));
		if (ids.length === 0) {
			error = "Select at least one active source with a stored API key.";
			return;
		}
		void triggerRegistryRefresh({ connectionIds: ids });
	}

	async function saveSource(event: SubmitEvent) {
		event.preventDefault();
		if (!aggregate && !apiBaseUrl.trim() && !modelsUrl.trim()) {
			error = "A direct provider needs an API base URL or a models URL.";
			return;
		}
		saving = true;
		error = null;
		triggerMessage = null;
		try {
			const payload: Record<string, unknown> = {
				name,
				slug,
				adapter,
				description: "",
				apiBaseUrl: apiBaseUrl || null,
				modelsUrl: modelsUrl || null,
				catalogProviderSlug: aggregate ? null : catalogProviderSlug,
				status: "active",
				apiKey,
			};
			const res = await fetch("/api/admin/provider-connections", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			formOpen = false;
			resetForm();
			triggerMessage = "Provider source added. Refresh it when you are ready.";
			await loadSources();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to add provider source";
		} finally {
			saving = false;
		}
	}

	async function openDetail(jobId: string) {
		detailId = jobId;
		detailTitle = `Registry refresh ${jobId}`;
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		setJobIdInUrl(jobId);
		try {
			const res = await fetch(`/api/admin/ops/registry-refresh-jobs/${jobId}`, {
				credentials: "include",
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			detailData = (await res.json()) as Record<string, unknown>;
		} catch (err) {
			detailData = { error: err instanceof Error ? err.message : "Failed to load detail" };
		} finally {
			detailLoading = false;
		}
	}

	function closeDetail() {
		detailOpen = false;
		setJobIdInUrl(null);
	}

	async function cancelJob() {
		if (!detailId) return;
		cancelBusy = true;
		try {
			const res = await fetch(
				`/api/admin/ops/registry-refresh-jobs/${detailId}?action=cancel`,
				{ method: "POST", credentials: "include" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			await fetchJobs();
			await openDetail(detailId);
		} catch (err) {
			alert(err instanceof Error ? err.message : "Cancel failed");
		} finally {
			cancelBusy = false;
		}
	}

	$effect(() => {
		const _ = [offset, statusFilter, createdFrom, createdTo];
		void fetchJobs();
	});

	onMount(() => {
		void loadSources();
		if (initialJobId) void openDetail(initialJobId);
	});
</script>

<div class="space-y-4">
	<p class="text-sm text-slate-600 dark:text-slate-400">
		Refresh any provider source, or all of them, into staged models. OpenRouter is one source: a single refresh loads every provider and model it lists. Add a direct provider for a host OpenRouter does not cover. OpenRouter uses the API key stored on its provider source.
	</p>

	<section class="space-y-3 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Provider sources</h2>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					onclick={() => {
						formOpen = !formOpen;
						if (formOpen) resetForm();
					}}
					class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-800"
				>
					{formOpen ? "Close form" : "Add provider"}
				</button>
				<button
					type="button"
					onclick={refreshSelected}
					disabled={triggerBusy || selectedIds.length === 0}
					class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50"
				>
					Refresh selected
				</button>
				<button
					type="button"
					onclick={() => void triggerRegistryRefresh({ connectionIds: refreshable.map((row) => row.id) })}
					disabled={triggerBusy || refreshable.length === 0}
					class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
				>
					{triggerBusy ? "Starting…" : "Refresh all"}
				</button>
			</div>
		</div>

		{#if formOpen}
			<form class="grid gap-3 sm:grid-cols-2" onsubmit={saveSource}>
				<p class="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400">
					{#if adapter === "openrouter"}
						OpenRouter stays one source. Store its API key here. The environment variable is not used.
					{:else if aggregate}
						Artificial Analysis enriches models that are already staged. It does not add a model host.
					{:else}
						Use a direct adapter for a provider that is not in the OpenRouter catalog.
					{/if}
				</p>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Name</span>
					<input
						class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2"
						value={name}
						required
						oninput={(event) => {
							name = (event.currentTarget as HTMLInputElement).value;
							if (!slugTouched) slug = slugify(name);
						}}
					/>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Slug</span>
					<input
						class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2"
						bind:value={slug}
						required
						oninput={() => (slugTouched = true)}
					/>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Adapter</span>
					<select class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={adapter}>
						{#each adapters as option (option.id)}
							<option value={option.id}>{option.label}</option>
						{/each}
					</select>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Catalog provider slug</span>
					<input
						class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2 disabled:opacity-50"
						bind:value={catalogProviderSlug}
						disabled={aggregate}
						required={!aggregate}
						placeholder={aggregate ? "Not used for this adapter" : "mistral"}
					/>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">API base URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={apiBaseUrl} placeholder="https://api.example.com/v1" />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Models URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={modelsUrl} placeholder="Optional if the base URL ends in /models" />
				</label>
				<label class="block text-sm sm:col-span-2">
					<span class="text-slate-700 dark:text-slate-300">API key</span>
					<input type="password" autocomplete="new-password" class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={apiKey} required />
				</label>
				<div class="sm:col-span-2">
					<button type="submit" class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50" disabled={saving}>
						{saving ? "Saving…" : "Save provider source"}
					</button>
				</div>
			</form>
		{/if}

		{#if sourcesLoading}
			<p class="text-sm text-slate-500">Loading provider sources…</p>
		{:else if sources.length === 0}
			<p class="text-sm text-slate-500">No provider sources yet. Add OpenRouter, or a direct provider OpenRouter does not cover.</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="min-w-full text-sm">
					<thead class="text-left text-xs uppercase text-slate-500">
						<tr>
							<th class="px-2 py-2">
								<input type="checkbox" checked={allRefreshableSelected} onchange={toggleAllRefreshable} aria-label="Select all sources that can refresh" />
							</th>
							<th class="px-2 py-2">Source</th>
							<th class="px-2 py-2">Kind</th>
							<th class="px-2 py-2">Key</th>
							<th class="px-2 py-2">Last refresh</th>
							<th class="px-2 py-2"></th>
						</tr>
					</thead>
					<tbody>
						{#each sources as row (row.id)}
							<tr class="border-t border-slate-100 dark:border-gray-800">
								<td class="px-2 py-2">
									<input
										type="checkbox"
										checked={selectedIds.includes(row.id)}
										disabled={!canRefresh(row)}
										aria-label={`Select ${row.name}`}
										onchange={() => toggleSelected(row.id)}
									/>
								</td>
								<td class="px-2 py-2">
									<div class="font-medium text-slate-900 dark:text-white">{row.name}</div>
									<div class="text-xs text-slate-500">{sourceHint(row)}</div>
								</td>
								<td class="px-2 py-2 text-slate-700 dark:text-slate-300">{sourceKind(row)}</td>
								<td class="px-2 py-2 text-slate-700 dark:text-slate-300">
									{keyLabel(row)}{row.status === "inactive" ? " · inactive" : ""}
								</td>
								<td class="px-2 py-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">{fmtTime(row.lastRefreshAt)}</td>
								<td class="px-2 py-2 text-right">
									<button
										type="button"
										onclick={() => void triggerRegistryRefresh({ connectionIds: [row.id] })}
										disabled={triggerBusy || !canRefresh(row)}
										class="text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-50 disabled:no-underline"
									>
										Refresh
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
		{#if sources.some((row) => !canRefresh(row))}
			<p class="text-xs text-slate-500 dark:text-slate-400">
				Refresh all includes every active source with a stored key. OpenRouter does not use an environment variable.
			</p>
		{/if}
		{#if triggerMessage}
			<p class="text-xs text-green-600 dark:text-green-400">{triggerMessage}</p>
		{/if}
	</section>

	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<label for="rr-status" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Status</label>
			<select
				id="rr-status"
				bind:value={statusFilter}
				onchange={() => (offset = 0)}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
			>
				<option value="">All statuses</option>
				{#each REGISTRY_REFRESH_STATUSES as s}
					<option value={s}>{s}</option>
				{/each}
			</select>
		</div>
		<label class="text-xs font-medium text-slate-500 dark:text-slate-400">
			Created from
			<input
				type="date"
				bind:value={createdFrom}
				onchange={() => (offset = 0)}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
			/>
		</label>
		<label class="text-xs font-medium text-slate-500 dark:text-slate-400">
			Created to
			<input
				type="date"
				bind:value={createdTo}
				onchange={() => (offset = 0)}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
			/>
		</label>
		<button
			type="button"
			onclick={() => void fetchJobs()}
			disabled={loading}
			class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50"
		>
			Refresh list
		</button>
	</div>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	{#if loading && jobs.length === 0}
		<p class="text-sm text-slate-500">Loading registry refresh jobs…</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/50">
					<tr>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Job</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Status</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Trigger</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Sources</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Progress</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Fetched</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Created</th>
						<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Details</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
					{#each jobs as job}
						<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/40">
							<td class="px-3 py-2 font-mono text-xs">{job._id}</td>
							<td class="px-3 py-2"><StatusBadge status={job.status} /></td>
							<td class="px-3 py-2">{job.trigger}</td>
							<td class="px-3 py-2 text-xs">{sourceLabel(job)}</td>
							<td class="px-3 py-2">{fmtProgressPct(job.progress)}</td>
							<td class="px-3 py-2">{job.totalFetched}</td>
							<td class="px-3 py-2 whitespace-nowrap text-xs">{fmtTime(job.createdAt)}</td>
							<td class="px-3 py-2">
								<button
									type="button"
									onclick={() => openDetail(job._id)}
									class="text-brand-600 dark:text-brand-400 hover:underline text-sm"
								>
									View
								</button>
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="8" class="px-3 py-4 text-slate-500">No registry refresh jobs yet.</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
			<span>{offset + 1}–{Math.min(offset + LIMIT, total)} of {total}</span>
			<div class="flex gap-2">
				<button
					type="button"
					disabled={offset === 0 || loading}
					onclick={() => (offset = Math.max(0, offset - LIMIT))}
					class="rounded border px-2 py-1 disabled:opacity-50"
				>
					Previous
				</button>
				<button
					type="button"
					disabled={offset + LIMIT >= total || loading}
					onclick={() => (offset += LIMIT)}
					class="rounded border px-2 py-1 disabled:opacity-50"
				>
					Next
				</button>
			</div>
		</div>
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
						{#if canCancel(status)}
							<button
								type="button"
								disabled={cancelBusy}
								onclick={cancelJob}
								class="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50"
							>
								Cancel job
							</button>
						{/if}
					{/if}
					<button
						type="button"
						onclick={closeDetail}
						class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800"
					>
						Close
					</button>
				</div>
			</div>
			<div class="flex-1 overflow-y-auto p-4 space-y-4">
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
	onClose={closeJsonModal}
/>
