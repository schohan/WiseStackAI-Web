<script lang="ts">
	import JsonBlock from "./ops/JsonBlock.svelte";
	import { formatBulkPromoteAuditSummary } from "../../lib/features/model-registry/workflows/catalog/bulk-promote-audit";

	interface OrgOption {
		_id: string;
		name: string;
		slug: string;
	}

	interface AuditEntry {
		_id: string;
		organizationId: string | null;
		actor: { userId: string | null; type: string; email: string | null };
		action: string;
		resourceType: string;
		resourceId: string | null;
		resourceStatus: string | null;
		resourceHref: string | null;
		before: Record<string, unknown> | null;
		after: Record<string, unknown> | null;
		timestamp: string;
	}

	const LIMIT = 50;

	let orgs = $state<OrgOption[]>([]);
	let entries = $state<AuditEntry[]>([]);
	let total = $state(0);
	let loading = $state(false);
	let error = $state<string | null>(null);

	let filterOrgId = $state<string>("");
	let filterFrom = $state("");
	let filterTo = $state("");
	let offset = $state(0);
	let selected = $state<AuditEntry | null>(null);
	let summaryCopied = $state(false);
	let closeButton = $state<HTMLButtonElement | null>(null);

	async function fetchOrgs() {
		try {
			const res = await fetch("/api/admin/organizations?limit=100", { credentials: "include" });
			if (!res.ok) return;
			const data = (await res.json()) as { organizations?: { _id: string; name: string; slug: string }[] };
			orgs = data.organizations ?? [];
		} catch {
			// ignore
		}
	}

	async function fetchAudit() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams();
			params.set("limit", String(LIMIT));
			params.set("offset", String(offset));
			if (filterOrgId) params.set("organizationId", filterOrgId);
			if (filterFrom) params.set("from", new Date(filterFrom).toISOString());
			if (filterTo) params.set("to", new Date(filterTo + "T23:59:59.999Z").toISOString());
			const res = await fetch(`/api/admin/audit?${params}`, { credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { entries: AuditEntry[]; total: number };
			entries = data.entries;
			total = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load audit";
			entries = [];
			total = 0;
		} finally {
			loading = false;
		}
	}

	function applyFilters() {
		offset = 0;
	}

	function summary(entry: AuditEntry): string {
		if (entry.after && typeof entry.after === "object") {
			const a = entry.after as Record<string, unknown>;
			if (typeof a.summary === "string" && a.summary.trim()) return a.summary;
			if (entry.action === "model.bulk_promote") {
				const succeeded =
					a.succeeded && typeof a.succeeded === "object"
						? (a.succeeded as Record<string, unknown>)
						: {};
				return formatBulkPromoteAuditSummary({
					created: Number(succeeded.created) || 0,
					updated: Number(succeeded.updated) || 0,
					unchanged: Number(succeeded.unchanged) || 0,
					skipped: Number(a.skippedCount) || 0,
					failed: Number(a.failedCount) || 0,
				});
			}
			if (a.amount != null && entry.action.includes("credit"))
				return `+${a.amount} credits`;
			if (a.plan != null) return `plan: ${a.plan}`;
			if (entry.action === "evaluation.run" && a.submitted === true) return "submitted";
			if (a.status != null) return String(a.status);
			if (a.name != null) return String(a.name);
			if (Object.keys(a).length > 0) return JSON.stringify(a);
		}
		if (entry.before && typeof entry.before === "object") {
			const b = entry.before as Record<string, unknown>;
			if (b.name != null) return String(b.name);
		}
		return entry.resourceType + (entry.resourceId ? ` ${entry.resourceId}` : "");
	}

	function actorLabel(entry: AuditEntry): string {
		const a = entry.actor;
		if (a.type === "system") return "system";
		if (a.type === "apikey") return a.email ? `api (${a.email})` : "api";
		if (a.email) return a.email;
		if (a.userId) return a.userId.slice(0, 8) + "…";
		return "—";
	}

	function orgName(orgId: string | null): string {
		if (!orgId) return "—";
		const o = orgs.find((x) => x._id === orgId);
		return o ? o.name : orgId.slice(0, 8) + "…";
	}

	function detailSummary(entry: AuditEntry): string {
		const text = summary(entry);
		const trimmed = text.trim();
		if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return text;
		try {
			return JSON.stringify(JSON.parse(trimmed), null, 2);
		} catch {
			return text;
		}
	}

	function hasPayload(value: Record<string, unknown> | null): boolean {
		return !!value && Object.keys(value).length > 0;
	}

	function closeDetail() {
		selected = null;
		summaryCopied = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (selected && event.key === "Escape") closeDetail();
	}

	async function copySummary() {
		if (!selected) return;
		try {
			await navigator.clipboard.writeText(detailSummary(selected));
			summaryCopied = true;
			setTimeout(() => (summaryCopied = false), 1500);
		} catch {
			summaryCopied = false;
		}
	}

	$effect(() => {
		fetchOrgs();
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

	$effect(() => {
		const _ = [offset, filterOrgId, filterFrom, filterTo];
		selected = null;
		fetchAudit();
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div class="space-y-4">
	<div class="flex flex-wrap items-end gap-3">
		<div>
			<label for="audit-org" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Tenant</label>
			<select
				id="audit-org"
				bind:value={filterOrgId}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			>
				<option value="">All tenants</option>
				{#each orgs as o}
					<option value={o._id}>{o.name}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="audit-from" class="block text-xs font-medium text-slate-500 dark:text-slate-400">From</label>
			<input
				id="audit-from"
				type="date"
				bind:value={filterFrom}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<div>
			<label for="audit-to" class="block text-xs font-medium text-slate-500 dark:text-slate-400">To</label>
			<input
				id="audit-to"
				type="date"
				bind:value={filterTo}
				class="mt-1 block rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
			/>
		</div>
		<button
			type="button"
			onclick={applyFilters}
			disabled={loading}
			class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
		>
			Apply
		</button>
	</div>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading && entries.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading audit log…</p>
	{:else if entries.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No audit entries found.</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/50">
					<tr>
						<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Time</th>
						<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Tenant</th>
						<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Actor</th>
						<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Action</th>
						<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Summary</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-200 dark:divide-gray-700 bg-white dark:bg-gray-900">
					{#each entries as e (e._id)}
						<tr
							class="text-slate-700 dark:text-slate-300 {selected?._id === e._id
								? 'bg-slate-50 dark:bg-gray-800/70'
								: ''}"
						>
							<td class="whitespace-nowrap px-3 py-2 font-mono text-xs">
								{new Date(e.timestamp).toLocaleString()}
							</td>
							<td class="px-3 py-2">
								{#if e.organizationId}
									<a
										href="/app/admin/tenants/{e.organizationId}"
										class="text-brand-600 dark:text-brand-400 hover:underline"
									>
										{orgName(e.organizationId)}
									</a>
								{:else}
									—
								{/if}
							</td>
							<td class="px-3 py-2 text-xs" title={e.actor.userId ?? undefined}>
								{actorLabel(e)}
							</td>
							<td class="px-3 py-2">{e.action}</td>
							<td class="max-w-lg truncate px-3 py-2">
								<button
									type="button"
									class="block w-full min-w-0 max-w-full cursor-pointer truncate text-left text-brand-600 hover:underline dark:text-brand-400"
									aria-expanded={selected?._id === e._id}
									aria-controls="audit-detail"
									aria-label={`View full summary for ${e.action}`}
									onclick={() => (selected = e)}
								>
									{summary(e)}{#if e.resourceStatus} <span class="text-slate-500 dark:text-slate-400">· now {e.resourceStatus}</span>{/if}
								</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
			<span>
				{offset + 1}–{Math.min(offset + LIMIT, total)} of {total}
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
	<div
		class="fixed inset-0 z-[60] flex justify-end"
		role="dialog"
		aria-modal="true"
		aria-labelledby="audit-detail-title"
	>
		<button
			type="button"
			class="absolute inset-0 bg-black/40"
			aria-label="Close audit details"
			onclick={closeDetail}
		></button>
		<aside
			id="audit-detail"
			class="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-elevated animate-audit-slide-in dark:bg-gray-900"
		>
			<div class="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-gray-800">
				<div class="min-w-0">
					<p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
						Audit entry
					</p>
					<h2 id="audit-detail-title" class="mt-1 break-words text-lg font-semibold text-slate-900 dark:text-white">
						{entry.action}
					</h2>
					<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
						{new Date(entry.timestamp).toLocaleString()}
						<span aria-hidden="true"> · </span>
						{orgName(entry.organizationId)}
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
				<section>
					<div class="flex items-center justify-between gap-2">
						<h3 class="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
							Summary
						</h3>
						<button
							type="button"
							onclick={copySummary}
							class="text-xs text-brand-600 hover:underline dark:text-brand-400"
						>
							{summaryCopied ? "Copied" : "Copy"}
						</button>
					</div>
					<p class="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
						{detailSummary(entry)}
						{#if entry.resourceStatus}
							<span class="text-slate-500 dark:text-slate-400"> · now {entry.resourceStatus}</span>
						{/if}
					</p>
					{#if entry.resourceHref}
						<a
							href={entry.resourceHref}
							class="mt-2 inline-block text-sm text-brand-600 hover:underline dark:text-brand-400"
						>
							Open in Ops
						</a>
					{/if}
				</section>

				<section>
					<h3 class="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Details</h3>
					<dl class="mt-2 space-y-2 text-sm">
						<div class="grid grid-cols-[5.5rem_1fr] gap-x-3">
							<dt class="text-slate-500 dark:text-slate-400">Tenant</dt>
							<dd class="text-slate-800 dark:text-slate-200">
								{#if entry.organizationId}
									<a
										href="/app/admin/tenants/{entry.organizationId}"
										class="text-brand-600 hover:underline dark:text-brand-400"
									>
										{orgName(entry.organizationId)}
									</a>
								{:else}
									—
								{/if}
							</dd>
						</div>
						<div class="grid grid-cols-[5.5rem_1fr] gap-x-3">
							<dt class="text-slate-500 dark:text-slate-400">Actor</dt>
							<dd class="min-w-0 text-slate-800 dark:text-slate-200">
								{actorLabel(entry)}
								<span class="text-slate-500 dark:text-slate-400">({entry.actor.type})</span>
								{#if entry.actor.userId}
									<span class="mt-0.5 block break-all font-mono text-xs text-slate-500 dark:text-slate-400">
										{entry.actor.userId}
									</span>
								{/if}
							</dd>
						</div>
						<div class="grid grid-cols-[5.5rem_1fr] gap-x-3">
							<dt class="text-slate-500 dark:text-slate-400">Action</dt>
							<dd class="break-all font-mono text-xs text-slate-800 dark:text-slate-200">{entry.action}</dd>
						</div>
						<div class="grid grid-cols-[5.5rem_1fr] gap-x-3">
							<dt class="text-slate-500 dark:text-slate-400">Resource</dt>
							<dd class="min-w-0 text-slate-800 dark:text-slate-200">
								{entry.resourceType}
								{#if entry.resourceId}
									<span class="mt-0.5 block break-all font-mono text-xs text-slate-500 dark:text-slate-400">
										{entry.resourceId}
									</span>
								{/if}
							</dd>
						</div>
					</dl>
				</section>

				{#if hasPayload(entry.before)}
					<JsonBlock title="Before" data={entry.before} maxHeight="none" />
				{/if}
				{#if hasPayload(entry.after) && summary(entry) !== JSON.stringify(entry.after)}
					<JsonBlock title="After" data={entry.after} maxHeight="none" />
				{/if}
			</div>
		</aside>
	</div>
{/if}

<style>
	@keyframes auditSlideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.animate-audit-slide-in {
		animation: auditSlideIn 0.22s ease-out;
	}
</style>
