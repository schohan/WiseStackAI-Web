<script lang="ts">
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
			if (a.status != null) return String(a.status);
			if (a.name != null) return String(a.name);
			if (Object.keys(a).length > 0) return JSON.stringify(a).slice(0, 60);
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

	$effect(() => {
		fetchOrgs();
	});

	$effect(() => {
		const _ = [offset, filterOrgId, filterFrom, filterTo];
		fetchAudit();
	});
</script>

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
					{#each entries as e}
						<tr class="text-slate-700 dark:text-slate-300">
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
							<td class="max-w-lg truncate px-3 py-2 text-slate-600 dark:text-slate-400" title={summary(e)}>
								{summary(e)}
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
