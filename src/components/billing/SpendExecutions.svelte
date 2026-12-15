<script lang="ts">
	interface ExecutionLine {
		id: string;
		createdAt: string;
		reason: string;
		credits: number;
		name: string;
		activityId: string | null;
		createdBy: string | null;
		memberName: string;
	}

	interface Props {
		orgId: string;
		/** When set, the caller may filter to one member. Otherwise the API returns only their lines. */
		canViewOrg?: boolean;
		memberId?: string;
	}

	let { orgId, canViewOrg = false, memberId = "" }: Props = $props();

	const REASON_LABEL: Record<string, string> = {
		benchmark_run: "Benchmark",
		quick_compare: "Quick Compare",
		quick_prompt: "Prompt test",
		golden_synthesis: "Golden synthesis",
		drift_monitor: "Drift monitor",
		quality_analysis: "Quality analysis",
		safety_analysis: "Safety analysis",
		storage_overage: "Storage",
		archive: "Archive",
		refund: "Refund",
	};

	let reason = $state("");
	let lines = $state<ExecutionLine[]>([]);
	let nextCursor = $state<string | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	function credits(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	function reasonLabel(value: string): string {
		return REASON_LABEL[value] ?? value.replace(/_/g, " ");
	}

	function when(value: string): string {
		const date = new Date(value);
		if (Number.isNaN(date.getTime())) return value;
		return date.toLocaleString();
	}

	function query(cursor: string | null): string {
		const to = new Date();
		const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
		const params = new URLSearchParams({
			from: from.toISOString(),
			to: to.toISOString(),
		});
		if (reason) params.set("reason", reason);
		if (canViewOrg && memberId) params.set("createdBy", memberId);
		if (cursor) params.set("cursor", cursor);
		return params.toString();
	}

	async function load(cursor: string | null) {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/spend/executions?${query(cursor)}`, {
				credentials: "include",
			});
			const data = (await res.json().catch(() => ({}))) as {
				executions?: ExecutionLine[];
				nextCursor?: string | null;
				error?: string;
			};
			if (!res.ok) throw new Error(data.error ?? "Failed to load executions");
			lines = cursor ? [...lines, ...(data.executions ?? [])] : (data.executions ?? []);
			nextCursor = data.nextCursor ?? null;
		} catch (err) {
			if (!cursor) lines = [];
			error = err instanceof Error ? err.message : "Failed to load executions";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void orgId;
		void reason;
		void memberId;
		void canViewOrg;
		void load(null);
	});
</script>

<section class="card">
	<div class="card-header flex flex-wrap items-start justify-between gap-3">
		<div>
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
				{canViewOrg && !memberId ? "Executions" : "My executions"}
			</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				Credits spent on each run in the last 30 days. A refund shows as a negative line.
			</p>
		</div>
		<label class="text-xs text-slate-500 dark:text-slate-400">
			Activity
			<select class="form-input mt-1 text-xs py-1" bind:value={reason}>
				<option value="">All</option>
				<option value="benchmark_run">Benchmark</option>
				<option value="quick_compare">Quick Compare</option>
				<option value="quick_prompt">Prompt test</option>
				<option value="golden_synthesis">Golden synthesis</option>
			</select>
		</label>
	</div>
	<div class="card-body">
		{#if error}
			<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
		{/if}
		{#if lines.length === 0 && !loading}
			<p class="text-sm text-slate-500 dark:text-slate-400">No executions in this period.</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="min-w-full text-sm">
					<thead class="text-left text-xs text-slate-500 dark:text-slate-400">
						<tr>
							<th class="py-2 pr-3 font-medium">When</th>
							<th class="py-2 pr-3 font-medium">Activity</th>
							<th class="py-2 pr-3 font-medium">Name</th>
							{#if canViewOrg}
								<th class="py-2 pr-3 font-medium">Member</th>
							{/if}
							<th class="py-2 pr-3 font-medium text-right">Credits</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each lines as line (line.id)}
							<tr>
								<td class="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{when(line.createdAt)}</td>
								<td class="py-2 pr-3">{reasonLabel(line.reason)}</td>
								<td class="py-2 pr-3">
									<div class="max-w-xs truncate text-slate-800 dark:text-slate-100">{line.name}</div>
									{#if line.activityId}
										<div class="text-xs text-slate-400 truncate">{line.activityId}</div>
									{/if}
								</td>
								{#if canViewOrg}
									<td class="py-2 pr-3">{line.memberName}</td>
								{/if}
								<td class="py-2 pr-3 text-right tabular-nums font-medium">{credits(line.credits)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
		{#if nextCursor}
			<button aria-busy={loading}
				type="button"
				class="btn btn--secondary mt-4"
				disabled={loading}
				onclick={() => load(nextCursor)}
			>
				{loading ? "Loading…" : "Load more"}
			</button>
		{:else if loading}
			<p class="mt-3 text-sm text-slate-500 dark:text-slate-400">Loading executions…</p>
		{/if}
	</div>
</section>
