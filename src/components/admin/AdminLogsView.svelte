<script lang="ts">
	import JsonBlock from "./ops/JsonBlock.svelte";

	interface OrgOption {
		_id: string;
		name: string;
		slug: string;
	}

	interface LogEntry {
		id: string;
		time: string | null;
		level: string;
		service: string | null;
		tenant: string | null;
		tenantName: string | null;
		user: string | null;
		userEmail: string | null;
		action: string;
		workflow: string | null;
		step: string | null;
		phase: string | null;
		message: string;
		requestId: string | null;
		params: unknown;
		jobId: string | null;
		sourceFile: string;
		fields: Record<string, unknown>;
	}

	type SortKey = "time" | "tenant" | "user" | "action" | "level";
	type SortOrder = "asc" | "desc";

	interface Filters {
		tenant: string;
		user: string;
		action: string;
		level: string;
		service: string;
		workflow: string;
		requestId: string;
		q: string;
		from: string;
		to: string;
	}

	const LIMIT = 50;
	const emptyFilters = (): Filters => ({
		tenant: "",
		user: "",
		action: "",
		level: "",
		service: "",
		workflow: "",
		requestId: "",
		q: "",
		from: "",
		to: "",
	});

	let orgs = $state<OrgOption[]>([]);
	let entries = $state<LogEntry[]>([]);
	let total = $state(0);
	let scannedLines = $state(0);
	let files = $state<string[]>([]);
	let directories = $state<string[]>([]);
	let notice = $state<string | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let draft = $state<Filters>(emptyFilters());
	let applied = $state<Filters>(emptyFilters());
	let sort = $state<SortKey>("time");
	let order = $state<SortOrder>("desc");
	let offset = $state(0);
	let refreshToken = $state(0);
	let selected = $state<LogEntry | null>(null);
	let closeButton = $state<HTMLButtonElement | null>(null);
	let copiedRequestId = $state(false);
	let requestSerial = 0;
	let requestFromUrl = $state(false);

	const levels = ["trace", "debug", "info", "warn", "error", "fatal"];
	const services = ["control-plane", "execution-plane"];
	const columns: { key: SortKey; label: string }[] = [
		{ key: "time", label: "Time" },
		{ key: "level", label: "Level" },
		{ key: "tenant", label: "Tenant" },
		{ key: "user", label: "User" },
		{ key: "action", label: "Action" },
	];

	async function fetchOrgs() {
		try {
			const res = await fetch("/api/admin/organizations?limit=100", { credentials: "include" });
			if (!res.ok) return;
			const data = (await res.json()) as { organizations?: OrgOption[] };
			orgs = data.organizations ?? [];
		} catch {
			// The tenant box still accepts an id when the org list is unavailable.
		}
	}

	async function fetchLogs() {
		const serial = ++requestSerial;
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams();
			params.set("limit", String(LIMIT));
			params.set("offset", String(offset));
			params.set("sort", sort);
			params.set("order", order);
			if (applied.tenant) params.set("tenant", applied.tenant);
			if (applied.user) params.set("user", applied.user);
			if (applied.action) params.set("action", applied.action);
			if (applied.level) params.set("level", applied.level);
			if (applied.service) params.set("service", applied.service);
			if (applied.workflow) params.set("workflow", applied.workflow);
			if (applied.requestId) params.set("requestId", applied.requestId);
			if (applied.q) params.set("q", applied.q);
			if (applied.from) params.set("from", new Date(applied.from).toISOString());
			if (applied.to) params.set("to", new Date(applied.to).toISOString());
			const res = await fetch(`/api/admin/logs?${params}`, { credentials: "include" });
			if (serial !== requestSerial) return;
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as {
				entries: LogEntry[];
				total: number;
				scannedLines: number;
				files: string[];
				directories: string[];
				notice: string | null;
			};
			entries = data.entries;
			total = data.total;
			scannedLines = data.scannedLines;
			files = data.files;
			directories = data.directories;
			notice = data.notice;
		} catch (err) {
			if (serial !== requestSerial) return;
			error = err instanceof Error ? err.message : "Failed to load logs";
			entries = [];
			total = 0;
		} finally {
			if (serial === requestSerial) loading = false;
		}
	}

	function applyFilters(event?: Event) {
		event?.preventDefault();
		const next = { ...draft, requestId: draft.requestId.trim() };
		draft = next;
		applied = next;
		offset = 0;
		syncRequestParam(next.requestId);
		refreshToken += 1;
	}

	function clearFilters() {
		draft = emptyFilters();
		applied = emptyFilters();
		offset = 0;
		sort = "time";
		order = "desc";
		syncRequestParam("");
		refreshToken += 1;
	}

	function traceRequest(requestId: string) {
		const next = requestId.trim();
		if (!next) return;
		draft = { ...draft, requestId: next };
		applied = { ...applied, requestId: next };
		sort = "time";
		order = "asc";
		offset = 0;
		selected = null;
		syncRequestParam(next);
		refreshToken += 1;
	}

	function syncRequestParam(requestId: string) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (requestId) url.searchParams.set("requestId", requestId);
		else url.searchParams.delete("requestId");
		const next = `${url.pathname}${url.search}${url.hash}`;
		if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
			window.history.replaceState(null, "", next);
		}
	}

	async function copyRequestId(value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copiedRequestId = true;
			setTimeout(() => (copiedRequestId = false), 1500);
		} catch {
			copiedRequestId = false;
		}
	}

	function setSort(next: SortKey) {
		if (sort === next) order = order === "asc" ? "desc" : "asc";
		else {
			sort = next;
			order = next === "time" ? "desc" : "asc";
		}
		offset = 0;
	}

	function tenantLabel(entry: LogEntry): string {
		if (entry.tenantName) return entry.tenantName;
		if (!entry.tenant) return "—";
		const org = orgs.find((item) => item._id === entry.tenant);
		return org?.name ?? entry.tenant;
	}

	function userLabel(entry: LogEntry): string {
		return entry.userEmail ?? entry.user ?? "—";
	}

	function levelClass(level: string): string {
		if (level === "error" || level === "fatal") return "text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/40";
		if (level === "warn") return "text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40";
		if (level === "debug" || level === "trace" || level === "raw") {
			return "text-slate-500 bg-slate-100 dark:text-slate-400 dark:bg-gray-800";
		}
		return "text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-gray-800";
	}

	function sortMark(key: SortKey): string {
		if (sort !== key) return "";
		return order === "asc" ? "↑" : "↓";
	}

	function closeDetail() {
		selected = null;
		copiedRequestId = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (selected && event.key === "Escape") closeDetail();
	}

	$effect(() => {
		fetchOrgs();
	});

	$effect(() => {
		if (requestFromUrl || typeof window === "undefined") return;
		requestFromUrl = true;
		const requestId = new URL(window.location.href).searchParams.get("requestId")?.trim().slice(0, 200) ?? "";
		if (!requestId) return;
		const next = { ...emptyFilters(), requestId };
		draft = next;
		applied = next;
		order = "asc";
		offset = 0;
	});

	$effect(() => {
		if (!requestFromUrl) return;
		const _ = [
			offset,
			sort,
			order,
			refreshToken,
			applied.tenant,
			applied.user,
			applied.action,
			applied.level,
			applied.service,
			applied.workflow,
			applied.requestId,
			applied.q,
			applied.from,
			applied.to,
		];
		selected = null;
		fetchLogs();
	});

	$effect(() => {
		if (!selected || typeof document === "undefined") return;
		const previous = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		closeButton?.focus();
		return () => {
			document.body.style.overflow = previous;
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div class="space-y-4">
	<form class="flex flex-wrap items-end gap-3" onsubmit={applyFilters}>
		<div>
			<label for="logs-tenant" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Tenant</label>
			<input
				id="logs-tenant"
				list="logs-tenant-options"
				bind:value={draft.tenant}
				placeholder="Name, slug, or id"
				class="mt-1 block w-44 rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
			<datalist id="logs-tenant-options">
				{#each orgs as org (org._id)}
					<option value={org.name}>{org.slug}</option>
				{/each}
			</datalist>
		</div>
		<div>
			<label for="logs-user" class="block text-xs font-medium text-slate-500 dark:text-slate-400">User</label>
			<input
				id="logs-user"
				bind:value={draft.user}
				placeholder="Email or id"
				class="mt-1 block w-44 rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="logs-action" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Action</label>
			<input
				id="logs-action"
				bind:value={draft.action}
				placeholder="workflow_started, run…"
				class="mt-1 block w-48 rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="logs-level" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Level</label>
			<select
				id="logs-level"
				bind:value={draft.level}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			>
				<option value="">All levels</option>
				{#each levels as level}
					<option value={level}>{level}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="logs-service" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Service</label>
			<select
				id="logs-service"
				bind:value={draft.service}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			>
				<option value="">All services</option>
				{#each services as service}
					<option value={service}>{service}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="logs-workflow" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Workflow</label>
			<input
				id="logs-workflow"
				bind:value={draft.workflow}
				placeholder="evaluation"
				class="mt-1 block w-36 rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="logs-request" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Request id</label>
			<input
				id="logs-request"
				bind:value={draft.requestId}
				placeholder="Exact id"
				spellcheck="false"
				class="mt-1 block w-64 rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="logs-from" class="block text-xs font-medium text-slate-500 dark:text-slate-400">From</label>
			<input
				id="logs-from"
				type="datetime-local"
				bind:value={draft.from}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="logs-to" class="block text-xs font-medium text-slate-500 dark:text-slate-400">To</label>
			<input
				id="logs-to"
				type="datetime-local"
				bind:value={draft.to}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div class="min-w-48 flex-1">
			<label for="logs-q" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Search</label>
			<input
				id="logs-q"
				bind:value={draft.q}
				placeholder="Message, job, request id, params"
				class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<button
			type="submit"
			disabled={loading}
			class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
		>
			Apply
		</button>
		<button
			type="button"
			onclick={clearFilters}
			class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-800"
		>
			Clear
		</button>
		<button
			type="button"
			onclick={() => (refreshToken += 1)}
			disabled={loading}
			class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-gray-800 disabled:opacity-50"
		>
			Refresh
		</button>
	</form>

	{#if notice}
		<p class="text-sm text-slate-500 dark:text-slate-400">{notice}</p>
	{/if}
	{#if files.length > 0}
		<p class="text-xs text-slate-400 dark:text-slate-500">
			{scannedLines} lines from {files.join(", ")}
			{#if directories.length > 0}
				in {directories.join(", ")}
			{/if}
		</p>
	{/if}

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading && entries.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading logs…</p>
	{:else if entries.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No log lines match these filters.</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/50">
					<tr>
						{#each columns as column (column.key)}
							<th
								class="px-3 py-2 text-left text-xs font-medium uppercase text-slate-500 dark:text-slate-400"
								aria-sort={sort === column.key ? (order === "asc" ? "ascending" : "descending") : "none"}
							>
								<button
									type="button"
									class="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
									onclick={() => setSort(column.key)}
								>
									{column.label}
									<span class="font-normal" aria-hidden="true">{sortMark(column.key)}</span>
								</button>
							</th>
						{/each}
						<th class="px-3 py-2 text-left text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Request id</th>
						<th class="px-3 py-2 text-left text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Message</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-200 dark:divide-gray-700 bg-white dark:bg-gray-900">
					{#each entries as entry (entry.id)}
						<tr class={selected?.id === entry.id ? "bg-slate-50 dark:bg-gray-800/70" : ""}>
							<td class="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300">
								{entry.time ? new Date(entry.time).toLocaleString() : "—"}
							</td>
							<td class="px-3 py-2">
								<span class="rounded px-1.5 py-0.5 text-xs font-medium {levelClass(entry.level)}">{entry.level}</span>
							</td>
							<td class="max-w-40 truncate px-3 py-2 text-slate-700 dark:text-slate-300" title={entry.tenant ?? undefined}>
								{#if entry.tenant && /^[a-f0-9]{24}$/i.test(entry.tenant)}
									<a href="/app/admin/tenants/{entry.tenant}" class="link">
										{tenantLabel(entry)}
									</a>
								{:else}
									{tenantLabel(entry)}
								{/if}
							</td>
							<td class="max-w-40 truncate px-3 py-2 text-xs text-slate-700 dark:text-slate-300" title={entry.user ?? undefined}>
								{userLabel(entry)}
							</td>
							<td class="max-w-56 truncate px-3 py-2 text-slate-800 dark:text-slate-200" title={entry.action}>
								<button
									type="button"
									class="link block w-full truncate"
									aria-expanded={selected?.id === entry.id}
									onclick={() => (selected = entry)}
								>
									{entry.action}
								</button>
							</td>
							<td class="max-w-44 px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
								{#if entry.requestId}
									<button
										type="button"
										class="link block max-w-44 truncate text-left"
										title="Show every line for this request"
										onclick={() => traceRequest(entry.requestId ?? "")}
									>
										{entry.requestId}
									</button>
								{:else}
									—
								{/if}
							</td>
							<td class="max-w-md px-3 py-2 text-slate-600 dark:text-slate-300">
								<button
									type="button"
									class="link block w-full truncate"
									onclick={() => (selected = entry)}
								>
									{entry.message || "—"}
								</button>
								{#if entry.workflow || entry.service}
									<p class="truncate text-xs text-slate-400 dark:text-slate-500">
										{[entry.service, entry.workflow, entry.phase].filter(Boolean).join(" · ")}
									</p>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
			<span>
				{total === 0 ? 0 : offset + 1}–{Math.min(offset + LIMIT, total)} of {total}
			</span>
			<div class="flex gap-2">
				<button
					type="button"
					disabled={offset === 0 || loading}
					onclick={() => (offset = Math.max(0, offset - LIMIT))}
					class="rounded border border-slate-300 dark:border-gray-600 px-2 py-1 text-sm disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-gray-800"
				>
					Previous
				</button>
				<button
					type="button"
					disabled={offset + LIMIT >= total || loading}
					onclick={() => (offset += LIMIT)}
					class="rounded border border-slate-300 dark:border-gray-600 px-2 py-1 text-sm disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-gray-800"
				>
					Next
				</button>
			</div>
		</div>
	{/if}
</div>

{#if selected}
	{@const entry = selected}
	<div class="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="log-detail-title">
		<button type="button" class="absolute inset-0 bg-black/40" aria-label="Close log details" onclick={closeDetail}></button>
		<aside class="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-elevated animate-log-slide-in dark:bg-gray-900">
			<div class="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-gray-800">
				<div class="min-w-0">
					<p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Log line</p>
					<h2 id="log-detail-title" class="mt-1 break-words text-lg font-semibold text-slate-900 dark:text-white">
						{entry.action}
					</h2>
					<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
						{entry.time ? new Date(entry.time).toLocaleString() : "No timestamp"}
						<span aria-hidden="true"> · </span>
						{entry.level}
					</p>
				</div>
				<button
					type="button"
					bind:this={closeButton}
					class="shrink-0 rounded-md p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
					onclick={closeDetail}
					aria-label="Close"
				>
					<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
			<div class="flex-1 space-y-6 overflow-y-auto px-5 py-4">
				{#if entry.message}
					<p class="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
						{entry.message}
					</p>
				{/if}
				<dl class="space-y-2 text-sm">
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Tenant</dt>
						<dd class="break-all text-slate-800 dark:text-slate-200">
							{tenantLabel(entry)}
							{#if entry.tenant}
								<span class="mt-0.5 block font-mono text-xs text-slate-500 dark:text-slate-400">{entry.tenant}</span>
							{/if}
						</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">User</dt>
						<dd class="break-all text-slate-800 dark:text-slate-200">
							{userLabel(entry)}
							{#if entry.user && entry.userEmail}
								<span class="mt-0.5 block font-mono text-xs text-slate-500 dark:text-slate-400">{entry.user}</span>
							{/if}
						</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Service</dt>
						<dd class="text-slate-800 dark:text-slate-200">{entry.service ?? "—"}</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Workflow</dt>
						<dd class="text-slate-800 dark:text-slate-200">{entry.workflow ?? "—"}</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Step</dt>
						<dd class="break-all text-slate-800 dark:text-slate-200">{entry.step ?? entry.phase ?? "—"}</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Job</dt>
						<dd class="break-all font-mono text-xs text-slate-800 dark:text-slate-200">{entry.jobId ?? "—"}</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">Request</dt>
						<dd class="break-all font-mono text-xs text-slate-800 dark:text-slate-200">
							{entry.requestId ?? "—"}
							{#if entry.requestId}
								<span class="mt-1 flex flex-wrap gap-3 font-sans text-xs">
									<button type="button" class="link" onclick={() => traceRequest(entry.requestId ?? "")}>
										Show this request
									</button>
									<button type="button" class="link" onclick={() => copyRequestId(entry.requestId ?? "")}>
										{copiedRequestId ? "Copied" : "Copy"}
									</button>
								</span>
							{/if}
							{#if entry.action === "execution plane request" && entry.requestId}
								<span class="mt-0.5 block font-sans text-[11px] text-slate-500 dark:text-slate-400">
									Sent to the execution plane on x-request-id.
								</span>
							{/if}
						</dd>
					</div>
					<div class="grid grid-cols-[6.5rem_1fr] gap-x-3">
						<dt class="text-slate-500 dark:text-slate-400">File</dt>
						<dd class="text-slate-800 dark:text-slate-200">{entry.sourceFile}</dd>
					</div>
				</dl>
				{#if entry.params !== null && entry.params !== undefined}
					<JsonBlock title="Request params" data={entry.params} maxHeight="none" />
				{/if}
				<JsonBlock title="Fields" data={entry.fields} maxHeight="none" />
			</div>
		</aside>
	</div>
{/if}

<style>
	@keyframes logSlideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.animate-log-slide-in {
		animation: logSlideIn 0.22s ease-out;
	}
</style>
