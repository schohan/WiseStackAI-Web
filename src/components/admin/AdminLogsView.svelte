<script lang="ts">
	import { onMount } from "svelte";
	import type { LogEntry } from "../../lib/modules/admin/log-file";
	import type { LogOutcome } from "../../lib/modules/admin/log-search";
	import { isRequestType, REQUEST_TYPES, type RequestType } from "../../lib/modules/admin/request-type";
	import type { TableSort } from "../../lib/table-sort";
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import SortHeader from "../ui/SortHeader.svelte";
	import JsonBlock from "./ops/JsonBlock.svelte";
	import { formatDuration, formatTime, levelBadge, OUTCOMES, requestTitle, resultLabel, type LogAnswer } from "./logs/log-format";
	import LogVolumeChart from "./logs/LogVolumeChart.svelte";
	import RequestPanel from "./logs/RequestPanel.svelte";

	const LIMIT = 50;
	const MINUTE = 60_000;
	const RANGES = [
		{ id: "15m", label: "Last 15 minutes", ms: 15 * MINUTE },
		{ id: "1h", label: "Last hour", ms: 60 * MINUTE },
		{ id: "24h", label: "Last 24 hours", ms: 1_440 * MINUTE },
		{ id: "7d", label: "Last 7 days", ms: 10_080 * MINUTE },
		{ id: "all", label: "Everything kept", ms: null },
	] as const;
	const VIEWS = [
		{ id: "requests", label: "Requests", title: "One row per request, with the jobs it started" },
		{ id: "lines", label: "All lines", title: "Every log line, including the processes' own" },
	] as const;
	const RESULTS = [
		{ id: "", label: "All" },
		{ id: "problems", label: "Warnings and errors" },
		{ id: "error", label: "Errors" },
	] as const;

	/** Everything that decides what is shown, and all of it is in the address, so a search can be shared. */
	const DEFAULTS = {
		range: "24h",
		from: "",
		to: "",
		org: "",
		user: "",
		requestId: "",
		type: "",
		q: "",
		outcome: "",
		changes: "",
		view: "requests",
		sort: "",
		order: "",
	};
	type Filters = typeof DEFAULTS;
	const KEYS = Object.keys(DEFAULTS) as (keyof Filters)[];

	function fromAddress(): Filters {
		const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
		return Object.fromEntries(KEYS.map((key) => [key, params.get(key)?.slice(0, 200) ?? DEFAULTS[key]])) as Filters;
	}

	/** What the boxes say, and what was searched for. Typing changes only the first. */
	let form = $state<Filters>({ ...DEFAULTS });
	let applied = $state<Filters | null>(null);
	let offset = $state(0);
	let refresh = $state(0);
	let answer = $state<LogAnswer | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let openId = $state<string | null>(null);
	let openLine = $state<LogEntry | null>(null);
	let orgOptions = $state<string[]>([]);
	let userOptions = $state<string[]>([]);
	let suggestTimer: ReturnType<typeof setTimeout> | undefined;

	const view = $derived(applied?.view === "lines" ? "lines" : "requests");
	const noun = $derived(view === "lines" ? "lines" : "requests");
	const filtered = $derived(applied !== null && KEYS.some((key) => key !== "view" && applied![key] !== DEFAULTS[key]));
	const sort = $derived<TableSort | null>(
		applied?.order ? { key: applied.sort || "time", direction: applied.order === "asc" ? "asc" : "desc" } : null,
	);
	const count = $derived(view === "lines" ? (answer?.entries?.length ?? 0) : (answer?.requests?.length ?? 0));
	const unmatched = $derived(
		answer?.matched.orgs?.length === 0
			? "No organization has that name, address name or ID."
			: answer?.matched.users?.length === 0
				? "No user has that email or ID."
				: null,
	);
	/** A name can match several customers; say which, so their requests aren't taken for one customer's. */
	const several = $derived(
		[answer?.matched.orgs, answer?.matched.users].filter((names) => names && names.length > 1).map((names) => names!.join(", ")),
	);

	onMount(() => {
		const filters = fromAddress();
		form = filters;
		applied = { ...filters };
	});

	$effect(() => {
		void refresh;
		if (!applied) return;
		const abort = new AbortController();
		void search(applied, offset, abort.signal);
		return () => abort.abort();
	});

	function apply(change: Partial<Filters> = {}) {
		const next = { ...form, ...change };
		for (const key of ["org", "user", "requestId", "q"] as const) next[key] = next[key].trim();
		form = next;
		if (applied && KEYS.every((key) => applied![key] === next[key])) return;
		offset = 0;
		applied = { ...next };
		const params = new URLSearchParams(KEYS.filter((key) => next[key] !== DEFAULTS[key]).map((key) => [key, next[key]]));
		history.replaceState(null, "", params.size > 0 ? `${location.pathname}?${params}` : location.pathname);
	}

	function searchParams(filters: Filters, from: number): URLSearchParams {
		const params = new URLSearchParams({ limit: String(LIMIT), offset: String(from) });
		for (const key of ["org", "user", "requestId", "type", "q", "outcome", "changes", "view", "sort", "order"] as const) {
			if (filters[key]) params.set(key, filters[key]);
		}
		if (filters.range === "custom") {
			for (const key of ["from", "to"] as const) {
				const time = Date.parse(filters[key]);
				if (!Number.isNaN(time)) params.set(key, new Date(time).toISOString());
			}
		} else {
			const ms = RANGES.find((range) => range.id === filters.range)?.ms;
			if (ms) params.set("from", new Date(Date.now() - ms).toISOString());
		}
		return params;
	}

	async function search(filters: Filters, from: number, signal: AbortSignal) {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/logs?${searchParams(filters, from)}`, { signal });
			const data = (await res.json()) as LogAnswer & { error?: string };
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			answer = data;
			// Whoever pastes a request ID wants that request, not a list of one.
			if (filters.requestId && data.requests?.length === 1) openId = data.requests[0]!.id;
		} catch (err) {
			if (signal.aborted) return;
			error = err instanceof Error ? err.message : "Couldn't read the logs";
			answer = null;
		}
		loading = false;
	}

	function suggest(what: "org" | "user", text: string) {
		clearTimeout(suggestTimer);
		if (text.trim().length < 2) return;
		suggestTimer = setTimeout(async () => {
			const path = what === "org" ? "organizations" : "users";
			const res = await fetch(`/api/admin/${path}?limit=10&search=${encodeURIComponent(text.trim())}`).catch(() => null);
			// The box takes any text, so it works without suggestions too.
			if (!res?.ok) return;
			const data = (await res.json()) as { organizations?: { name: string }[]; users?: { email?: string }[] };
			if (what === "org") orgOptions = (data.organizations ?? []).map((org) => org.name);
			else userOptions = (data.users ?? []).flatMap((user) => user.email ?? []);
		}, 250);
	}

	/** For a datetime-local box, which has no time zone of its own. */
	function localInput(ms: number): string {
		return new Date(ms - new Date(ms).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);
	}

	function chooseRange(range: string) {
		if (range !== "custom") return apply({ range, from: "", to: "" });
		apply({ range, from: localInput(Date.now() - 1_440 * MINUTE), to: localInput(Date.now() + MINUTE) });
	}

	function setSort(next: TableSort | null) {
		apply({ sort: next && next.key !== "time" ? next.key : "", order: next?.direction ?? "" });
	}

	function openEntry(entry: LogEntry) {
		const id = entry.requestId ?? entry.jobId;
		if (id) openId = id;
		else openLine = entry;
	}

	function typeLabel(type: RequestType): string {
		const found = answer?.types[type];
		return found ? `${REQUEST_TYPES[type]} (${found.toLocaleString()})` : REQUEST_TYPES[type];
	}

	const name = (id: string | null) => (id ? (answer?.names[id] ?? id) : "—");
	const countOf = (key: LogOutcome) =>
		answer ? (key === "ok" ? answer.total - answer.warning - answer.error : answer[key]) : 0;
</script>

<div class="space-y-4">
	<form
		class="card card-body space-y-3"
		onsubmit={(event) => {
			event.preventDefault();
			apply();
		}}
	>
		<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
			<label class="form-group">
				<span class="form-label">Time</span>
				<select class="form-select" value={form.range} onchange={(event) => chooseRange(event.currentTarget.value)}>
					{#each RANGES as range (range.id)}<option value={range.id}>{range.label}</option>{/each}
					<option value="custom">Custom range</option>
				</select>
			</label>
			<label class="form-group">
				<span class="form-label">Organization</span>
				<input
					class="form-input"
					type="search"
					list="log-orgs"
					autocomplete="off"
					placeholder="Name or ID"
					bind:value={form.org}
					oninput={() => suggest("org", form.org)}
					onchange={() => apply()}
				/>
			</label>
			<label class="form-group">
				<span class="form-label">User</span>
				<input
					class="form-input"
					type="search"
					list="log-users"
					autocomplete="off"
					placeholder="Email or ID"
					bind:value={form.user}
					oninput={() => suggest("user", form.user)}
					onchange={() => apply()}
				/>
			</label>
			<label class="form-group">
				<span class="form-label">Request type</span>
				<select class="form-select" value={form.type} onchange={(event) => apply({ type: event.currentTarget.value })}>
					<option value="">All types</option>
					{#each Object.keys(REQUEST_TYPES).filter(isRequestType) as type (type)}
						<option value={type}>{typeLabel(type)}</option>
					{/each}
				</select>
			</label>
			<label class="form-group">
				<span class="form-label">Request or job ID</span>
				<input
					class="form-input"
					type="search"
					autocomplete="off"
					spellcheck="false"
					placeholder="From the error page"
					bind:value={form.requestId}
					onchange={() => apply()}
				/>
			</label>
		</div>
		<datalist id="log-orgs">{#each orgOptions as option (option)}<option value={option}></option>{/each}</datalist>
		<datalist id="log-users">{#each userOptions as option (option)}<option value={option}></option>{/each}</datalist>

		{#if form.range === "custom"}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
				<label class="form-group">
					<span class="form-label">From</span>
					<input class="form-input" type="datetime-local" bind:value={form.from} onchange={() => apply()} />
				</label>
				<label class="form-group">
					<span class="form-label">To</span>
					<input class="form-input" type="datetime-local" bind:value={form.to} onchange={() => apply()} />
				</label>
			</div>
		{/if}

		<div class="flex flex-wrap items-center gap-3">
			<input
				class="form-input sm:max-w-xs"
				type="search"
				aria-label="Text in any log line"
				placeholder="Text in any log line"
				bind:value={form.q}
				onchange={() => apply()}
			/>
			<SegmentedControl
				label="Result"
				options={RESULTS}
				value={(applied?.outcome ?? "") as "" | "problems" | "error"}
				onChange={(outcome) => apply({ outcome })}
			/>
			<label class="flex items-center gap-2 text-sm text-ink-muted">
				<input
					type="checkbox"
					checked={form.changes === "1"}
					onchange={(event) => apply({ changes: event.currentTarget.checked ? "1" : "" })}
				/>
				Hide views and reads
			</label>
			<div class="flex gap-2 sm:ml-auto">
				{#if filtered}
					<button type="button" class="btn btn--ghost btn--sm" onclick={() => apply({ ...DEFAULTS, view: form.view })}>Clear</button>
				{/if}
				<button
					type="submit"
					class="btn btn--secondary btn--sm"
					aria-busy={loading}
					onclick={() => (refresh += 1)}
				>
					Refresh
				</button>
			</div>
		</div>
	</form>

	{#if error}
		<p class="notice notice--danger" role="alert">{error}</p>
	{/if}
	{#if answer?.notice}
		<p class="notice notice--info">{answer.notice}</p>
	{/if}
	{#if answer?.truncated}
		<p class="notice notice--warning">There is more in the log files than one search reads. These are the newest; choose a shorter time to be sure of the counts.</p>
	{/if}
	{#if several.length > 0}
		<p class="notice notice--info">That matches more than one: {several.join("; ")}.</p>
	{/if}

	{#if answer}
		<section class="card" aria-label="Results">
			<div class="card-body space-y-4 {loading ? 'opacity-60' : ''}">
				<div class="flex flex-wrap items-center gap-x-5 gap-y-2">
					<h2 class="section-title" role="status">{answer.total.toLocaleString()} {answer.total === 1 ? noun.slice(0, -1) : noun}</h2>
					{#if answer.total > 0}
						{#each ["ok", "warning", "error"] as const as key (key)}
							<span class="inline-flex items-center gap-1.5 text-sm text-ink-muted">
								<span class="size-2.5 rounded-sm {OUTCOMES[key].fill}" aria-hidden="true"></span>
								{OUTCOMES[key].label}
								<span class="tabular-nums text-ink">{countOf(key).toLocaleString()}</span>
							</span>
						{/each}
					{/if}
					<SegmentedControl class="sm:ml-auto" size="sm" label="Show" options={VIEWS} value={view} onChange={(next) => apply({ view: next, sort: "", order: "" })} />
				</div>
				{#if answer.buckets.length > 1}
					<LogVolumeChart
						buckets={answer.buckets}
						bucketMs={answer.bucketMs}
						{noun}
						onZoom={(from, to) => apply({ range: "custom", from: localInput(from), to: localInput(to) })}
					/>
				{/if}
			</div>

			{#if answer.total === 0}
				<p class="border-t border-line px-4 py-10 text-center text-sm text-ink-muted">
					{unmatched ??
						(applied?.requestId
							? "The log files have nothing under that ID. They may have rotated past it."
							: "Nothing matches. Try a longer time or fewer filters.")}
				</p>
			{:else}
				<div class="overflow-x-auto border-t border-line {loading ? 'opacity-60' : ''}">
					<table class="table">
						<thead class="table-header">
							<tr>
								<SortHeader key="time" {sort} onSort={setSort} align="left" class="px-4 py-3"><span class="uppercase">Time</span></SortHeader>
								{#if view === "requests"}
									<th scope="col" class="px-4 py-3">Request</th>
									<th scope="col" class="px-4 py-3">Result</th>
									<SortHeader key="duration" {sort} onSort={setSort} class="max-md:hidden px-4 py-3 text-right"><span class="uppercase">Took</span></SortHeader>
								{:else}
									<th scope="col" class="px-4 py-3">Line</th>
									<th scope="col" class="px-4 py-3">Level</th>
									<th scope="col" class="max-md:hidden px-4 py-3">Process</th>
								{/if}
								<th scope="col" class="max-lg:hidden px-4 py-3">Organization</th>
								<th scope="col" class="max-lg:hidden px-4 py-3">User</th>
							</tr>
						</thead>
						<tbody>
							{#if view === "requests"}
								{#each answer.requests ?? [] as request (request.id)}
									<tr class="table-row relative">
										<td class="table-cell align-top tabular-nums sm:whitespace-nowrap max-sm:pr-0 max-sm:text-xs">{formatTime(request.startedAt)}</td>
										<td class="table-cell align-top sm:min-w-56">
											<button
												type="button"
												class="break-all text-left font-medium text-ink after:absolute after:inset-0"
												onclick={() => (openId = request.id)}
											>
												{requestTitle(request)}
											</button>
											<p class="break-all text-xs text-ink-subtle">
												{#if request.name && request.path}<span class="font-mono">{request.method} {request.path}</span>{:else}{REQUEST_TYPES[request.type]}{/if}
												{#if request.jobs > 0 && request.path}· {request.jobs} {request.jobs === 1 ? "job" : "jobs"}{/if}
											</p>
											{#if request.problem}
												<p class="mt-0.5 line-clamp-2 break-words text-xs text-ink-muted">{request.problem}</p>
											{/if}
											<p class="mt-0.5 break-all text-xs text-ink-subtle lg:hidden">{name(request.orgId)} · {name(request.userId)}</p>
										</td>
										<td class="table-cell align-top">
											<span class="badge {OUTCOMES[request.outcome].badge}">
												{resultLabel(request)}
											</span>
										</td>
										<td class="table-cell max-md:hidden whitespace-nowrap text-right align-top tabular-nums">{formatDuration(request.durationMs)}</td>
										<td class="table-cell max-lg:hidden align-top">{name(request.orgId)}</td>
										<td class="table-cell max-lg:hidden break-all align-top">{name(request.userId)}</td>
									</tr>
								{/each}
							{:else}
								{#each answer.entries ?? [] as entry, index (index)}
									<tr class="table-row relative">
										<td class="table-cell align-top tabular-nums sm:whitespace-nowrap max-sm:pr-0 max-sm:text-xs">{formatTime(entry.time)}</td>
										<td class="table-cell align-top sm:min-w-56">
											<button
												type="button"
												class="break-all text-left font-medium text-ink after:absolute after:inset-0"
												onclick={() => openEntry(entry)}
											>
												{entry.message}
											</button>
											{#if entry.fields.path}
												<p class="break-all font-mono text-xs text-ink-subtle">{entry.fields.method} {entry.fields.path} {entry.fields.status}</p>
											{/if}
										</td>
										<td class="table-cell align-top"><span class="badge {levelBadge(entry.level)}">{entry.level}</span></td>
										<td class="table-cell max-md:hidden align-top">{entry.role ?? "—"}</td>
										<td class="table-cell max-lg:hidden align-top">{name(entry.orgId)}</td>
										<td class="table-cell max-lg:hidden break-all align-top">{name(entry.userId)}</td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
				</div>
				<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-ink-muted">
					<span>{(offset + 1).toLocaleString()}–{(offset + count).toLocaleString()} of {answer.total.toLocaleString()}</span>
					<div class="flex gap-2">
						<button type="button" class="btn btn--secondary btn--sm" disabled={offset === 0} onclick={() => (offset = Math.max(0, offset - LIMIT))}>
							Previous
						</button>
						<button type="button" class="btn btn--secondary btn--sm" disabled={offset + LIMIT >= answer.total} onclick={() => (offset += LIMIT)}>
							Next
						</button>
					</div>
				</div>
			{/if}
		</section>
	{:else if loading}
		<p class="text-sm text-ink-muted" role="status">Reading the log files…</p>
	{/if}
</div>

<RequestPanel
	id={openId}
	onclose={() => (openId = null)}
	onFilter={(filter) => {
		openId = null;
		apply({ requestId: "", ...filter });
	}}
/>

<GuideSlideOver open={openLine !== null} wide title={openLine?.message ?? "Line"} subtitle={formatTime(openLine?.time ?? null)} onclose={() => (openLine = null)}>
	{#if openLine}<JsonBlock data={openLine.fields} title="All fields" maxHeight="none" />{/if}
</GuideSlideOver>
