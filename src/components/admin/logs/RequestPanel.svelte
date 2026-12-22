<script lang="ts">
	import type { LogEntry } from "../../../lib/modules/admin/log-file";
	import type { RequestSummary } from "../../../lib/modules/admin/log-search";
	import { REQUEST_TYPES } from "../../../lib/modules/admin/request-type";
	import GuideSlideOver from "../../shared/GuideSlideOver.svelte";
	import JsonBlock from "../ops/JsonBlock.svelte";
	import { formatDuration, formatTime, levelBadge, OUTCOMES, requestTitle, resultLabel, type Names } from "./log-format";

	/** One request from start to finish, with the jobs it started. */
	let {
		id,
		onclose,
		onFilter,
	}: {
		/** Request or job id; null when closed. */
		id: string | null;
		onclose: () => void;
		onFilter: (filter: { org?: string; user?: string }) => void;
	} = $props();

	type Detail = { request: RequestSummary; jobIds: string[]; entries: LogEntry[]; total: number; names: Names };

	let detail = $state<Detail | null>(null);
	let error = $state<string | null>(null);
	let copied = $state<"id" | "link" | null>(null);

	/** In the summary above the timeline, or on the line already. */
	const SHOWN = new Set(["time", "level", "msg", "role", "service", "host", "pid", "requestId", "orgId", "userId", "err", "event", "message", "traceId", "spanId"]);

	$effect(() => {
		const wanted = id;
		detail = null;
		error = null;
		if (!wanted) return;
		const abort = new AbortController();
		void load(wanted, abort.signal);
		return () => abort.abort();
	});

	async function load(wanted: string, signal: AbortSignal) {
		try {
			const res = await fetch(`/api/admin/logs/${encodeURIComponent(wanted)}`, { signal });
			const data = (await res.json()) as Detail & { error?: string };
			if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
			detail = data;
		} catch (err) {
			if (!signal.aborted) error = err instanceof Error ? err.message : "Couldn't load this request";
		}
	}

	async function copy(what: "id" | "link", text: string) {
		await navigator.clipboard.writeText(text);
		copied = what;
		setTimeout(() => (copied = null), 1500);
	}

	function facts(entry: LogEntry): string {
		return Object.entries(entry.fields)
			.filter(([key]) => !SHOWN.has(key))
			.map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
			.join("  ");
	}

	function errorText(entry: LogEntry): string | null {
		const err = entry.fields.err as { type?: string; message?: string; stack?: string } | string | undefined;
		if (!err) return null;
		return typeof err === "string" ? err : (err.stack ?? `${err.type ?? "Error"}: ${err.message ?? ""}`);
	}
</script>

<GuideSlideOver
	open={id !== null}
	wide
	title={detail ? requestTitle(detail.request) : "Request"}
	subtitle={detail ? REQUEST_TYPES[detail.request.type] : undefined}
	contentKey={id}
	{onclose}
>
	{#if error}
		<p class="notice notice--danger" role="alert">{error}</p>
	{:else if !detail}
		<p role="status">Reading the log files…</p>
	{:else}
		{@const { request, names, entries } = detail}
		{#if request.problem}
			<p class="notice {request.outcome === 'error' ? 'notice--danger' : 'notice--warning'} break-words">{request.problem}</p>
		{/if}

		<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
			{#if request.path}
				<dt>Request</dt>
				<dd class="break-all font-mono text-xs leading-5 text-ink">{request.method} {request.path}</dd>
			{/if}
			<dt>Result</dt>
			<dd class="flex flex-wrap items-center gap-2 text-ink">
				<span class="badge {OUTCOMES[request.outcome].badge}">{resultLabel(request)}</span>
				{#if request.status}Answered {request.status} in{/if}
				{formatDuration(request.durationMs)}
			</dd>
			<dt>Started</dt>
			<dd class="text-ink">{formatTime(request.startedAt)}</dd>
			<dt>Organization</dt>
			<dd class="flex flex-wrap items-center gap-x-3 text-ink">
				{#if request.orgId}
					{@const org = request.orgId}
					<a class="link" href="/app/admin/tenants/{org}">{names[org] ?? org}</a>
					<button type="button" class="link" onclick={() => onFilter({ org })}>All its requests</button>
				{:else}—{/if}
			</dd>
			<dt>User</dt>
			<dd class="flex flex-wrap items-center gap-x-3 text-ink">
				{#if request.userId}
					{@const user = request.userId}
					<span class="break-all">{names[user] ?? user}</span>
					<button type="button" class="link" onclick={() => onFilter({ user })}>All their requests</button>
				{:else}—{/if}
			</dd>
			<dt>ID</dt>
			<dd class="flex flex-wrap items-center gap-x-3 text-ink">
				<span class="break-all font-mono text-xs">{request.id}</span>
				<button type="button" class="link" onclick={() => copy("id", request.id)}>{copied === "id" ? "Copied" : "Copy"}</button>
				<button
					type="button"
					class="link"
					onclick={() => copy("link", `${location.origin}/app/admin/logs?requestId=${encodeURIComponent(request.id)}`)}
				>
					{copied === "link" ? "Copied" : "Copy link"}
				</button>
			</dd>
			{#if detail.jobIds.length > 0}
				<dt>{detail.jobIds.length === 1 ? "Job" : "Jobs"}</dt>
				<dd class="break-all font-mono text-xs leading-5 text-ink">{detail.jobIds.join(", ")}</dd>
			{/if}
		</dl>

		<section aria-labelledby="request-timeline">
			<h3 id="request-timeline" class="section-title">Timeline</h3>
			{#if detail.total > entries.length}
				<p class="mt-1">The first {entries.length.toLocaleString()} of {detail.total.toLocaleString()} lines.</p>
			{/if}
			<ol class="mt-2 divide-y divide-line border-y border-line">
				{#each entries as entry, index (index)}
					{@const problem = errorText(entry)}
					<li class="py-2">
						<div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
							<span class="w-16 shrink-0 text-right text-xs tabular-nums text-ink-subtle">
								+{formatDuration((entry.time ?? request.startedAt) - request.startedAt)}
							</span>
							{#if entry.level !== "info"}<span class="badge {levelBadge(entry.level)}">{entry.level}</span>{/if}
							<span class="font-medium text-ink">{entry.message}</span>
							<span class="text-xs text-ink-subtle">{entry.role}</span>
						</div>
						<details class="ml-18 mt-0.5">
							<summary class="cursor-pointer text-xs wrap-anywhere text-ink-muted">{facts(entry) || "All fields"}</summary>
							<div class="mt-2"><JsonBlock data={entry.fields} title="All fields" /></div>
						</details>
						{#if problem}
							<pre class="ml-18 mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-muted p-2 text-xs text-ink">{problem}</pre>
						{/if}
					</li>
				{/each}
			</ol>
		</section>
	{/if}
</GuideSlideOver>
