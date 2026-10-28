<script lang="ts">
	interface SpendBucket {
		id: string | null;
		name: string;
		credits: number;
		runCount: number;
	}

	interface SpendReason {
		reason: string;
		credits: number;
		runCount: number;
	}

	interface SpendRun {
		activityId: string;
		reason: string;
		name: string;
		teamName: string;
		projectName: string;
		workspaceName: string;
		credits: number;
		models: string[];
	}

	interface SpendModel {
		modelId?: string;
		inferenceId?: string;
		displayName: string;
		providerSlug?: string;
		credits: number;
		runCount: number;
		input1kTokens?: number;
		output1kTokens?: number;
		currency?: string;
		rateSource?: string;
	}

	interface SpendSummary {
		from: string;
		to: string;
		previousFrom: string;
		previousTo: string;
		totalSpent: number;
		previousTotalSpent: number;
		totalAdded: number;
		previousTotalAdded: number;
		byReason: SpendReason[];
		byTeam: SpendBucket[];
		byProject: SpendBucket[];
		byMember: SpendBucket[];
		topRuns: SpendRun[];
		byModel: SpendModel[];
	}

	interface Props {
		orgId: string;
		/** Override the org billing spend URL, for the superadmin tenant page. */
		spendUrl?: string;
	}

	let { orgId, spendUrl }: Props = $props();

	const RANGES = [7, 30, 90] as const;
	const REASON_LABEL: Record<string, string> = {
		evaluation_run: "Evaluation",
		model_matcher: "Model match",
		quick_prompt: "Prompt test",
		golden_synthesis: "Golden synthesis",
		drift_monitor: "Drift monitor",
		quality_analysis: "Quality analysis",
		safety_analysis: "Safety analysis",
		storage_overage: "Storage",
		archive: "Archive",
		refund: "Refund",
	};

	let rangeDays = $state<(typeof RANGES)[number]>(30);
	let reason = $state("");
	let summary = $state<SpendSummary | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const modelHeading = $derived(
		reason && reason !== "evaluation_run"
			? `Models used by ${REASON_LABEL[reason] ?? reason}`
			: "Models used by evaluations",
	);

	function credits(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	function reasonLabel(value: string): string {
		return REASON_LABEL[value] ?? value.replace(/_/g, " ");
	}

	function rateLabel(row: SpendModel): string {
		if (row.input1kTokens == null && row.output1kTokens == null) return "Rate not recorded";
		const currency = row.currency ?? "USD";
		const input = row.input1kTokens ?? 0;
		const output = row.output1kTokens ?? 0;
		const source = row.rateSource === "backfill" ? " (current catalog)" : "";
		return `${currency} ${input} in / ${output} out per 1k tokens${source}`;
	}

	function rangeQuery(): string {
		const to = new Date();
		const from = new Date(to.getTime() - rangeDays * 24 * 60 * 60 * 1000);
		const params = new URLSearchParams({
			from: from.toISOString(),
			to: to.toISOString(),
		});
		if (reason) params.set("reason", reason);
		return params.toString();
	}

	async function loadSpend() {
		loading = true;
		error = null;
		try {
			const url = spendUrl ?? `/api/orgs/${orgId}/spend`;
			const res = await fetch(`${url}?${rangeQuery()}`, { credentials: "include" });
			const data = (await res.json().catch(() => ({}))) as SpendSummary & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to load credit spend");
			summary = data;
		} catch (err) {
			summary = null;
			error = err instanceof Error ? err.message : "Failed to load credit spend";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void orgId;
		void spendUrl;
		void rangeDays;
		void reason;
		void loadSpend();
	});
</script>

<section class="card">
	<div class="card-header flex flex-wrap items-start justify-between gap-3">
		<div>
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Credit spend</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				Credits leaving the wallet, grouped by member, team, project, run, and model.
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#each RANGES as days (days)}
				<button
					type="button"
					class="rounded-md px-2.5 py-1 text-xs font-medium {rangeDays === days
						? 'bg-brand-600 text-white'
						: 'border border-slate-300 dark:border-gray-600 text-slate-700 dark:text-slate-200'}"
					onclick={() => (rangeDays = days)}
				>
					{days}d
				</button>
			{/each}
			<label class="text-xs text-slate-500 dark:text-slate-400" for={`spend-reason-${orgId}`}>
				Activity
			</label>
			<select
				id={`spend-reason-${orgId}`}
				class="form-input text-xs py-1"
				bind:value={reason}
			>
				<option value="">All</option>
				<option value="evaluation_run">Evaluation</option>
				<option value="model_matcher">Model match</option>
				<option value="quick_prompt">Prompt test</option>
				<option value="golden_synthesis">Golden synthesis</option>
			</select>
		</div>
	</div>
	<div class="card-body space-y-6">
		{#if loading}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading spend…</p>
		{:else if error}
			<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
		{:else if summary}
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<p class="text-sm text-slate-500 dark:text-slate-400">Spent in this period</p>
					<p class="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
						{credits(summary.totalSpent)}
					</p>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						Previous period spent {credits(summary.previousTotalSpent)} credits.
					</p>
				</div>
				<div>
					<p class="text-sm text-slate-500 dark:text-slate-400">Credits added</p>
					<p class="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
						{credits(summary.totalAdded)}
					</p>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						Previous period added {credits(summary.previousTotalAdded)} credits.
					</p>
				</div>
			</div>

			{#if summary.totalSpent === 0 && summary.byReason.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400">No credit spend in this period.</p>
			{:else}
				<div class="grid gap-6 lg:grid-cols-2">
					<div>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">By activity</h3>
						<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
							{#each summary.byReason as row (row.reason)}
								<li class="flex items-center justify-between py-2">
									<span class="text-slate-700 dark:text-slate-200">
										{reasonLabel(row.reason)}
										<span class="text-slate-400">· {row.runCount} runs</span>
									</span>
									<span class="tabular-nums font-medium">{credits(row.credits)}</span>
								</li>
							{/each}
						</ul>
					</div>
					<div>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">By member</h3>
						<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
							{#each summary.byMember ?? [] as row (`member-${row.id ?? "none"}`)}
								<li class="flex items-center justify-between py-2">
									<span class="text-slate-700 dark:text-slate-200">
										{row.name}
										<span class="text-slate-400">· {row.runCount} runs</span>
									</span>
									<span class="tabular-nums font-medium">{credits(row.credits)}</span>
								</li>
							{:else}
								<li class="py-2 text-slate-500 dark:text-slate-400">No member spend.</li>
							{/each}
						</ul>
					</div>
					<div>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">By team</h3>
						<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
							{#each summary.byTeam as row (`team-${row.id ?? "none"}`)}
								<li class="flex items-center justify-between py-2">
									<span class="text-slate-700 dark:text-slate-200">
										{row.name}
										<span class="text-slate-400">· {row.runCount} runs</span>
									</span>
									<span class="tabular-nums font-medium">{credits(row.credits)}</span>
								</li>
							{:else}
								<li class="py-2 text-slate-500 dark:text-slate-400">No team spend.</li>
							{/each}
						</ul>
					</div>
					<div>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">By project</h3>
						<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
							{#each summary.byProject as row (`project-${row.id ?? "none"}`)}
								<li class="flex items-center justify-between py-2">
									<span class="text-slate-700 dark:text-slate-200">
										{row.name}
										<span class="text-slate-400">· {row.runCount} runs</span>
									</span>
									<span class="tabular-nums font-medium">{credits(row.credits)}</span>
								</li>
							{:else}
								<li class="py-2 text-slate-500 dark:text-slate-400">No project spend.</li>
							{/each}
						</ul>
					</div>
				</div>

				<div>
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Largest runs</h3>
					<div class="mt-2 overflow-x-auto">
						<table class="min-w-full text-sm">
							<thead class="text-left text-xs text-slate-500 dark:text-slate-400">
								<tr>
									<th class="py-2 pr-3 font-medium">Run</th>
									<th class="py-2 pr-3 font-medium">Activity</th>
									<th class="py-2 pr-3 font-medium">Team</th>
									<th class="py-2 pr-3 font-medium">Project</th>
									<th class="py-2 pr-3 font-medium">Workspace</th>
									<th class="py-2 pr-3 font-medium text-right">Credits</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
								{#each summary.topRuns as run (run.activityId)}
									<tr>
										<td class="py-2 pr-3 text-slate-800 dark:text-slate-100">
											<div class="max-w-xs truncate">{run.name}</div>
											{#if run.models.length > 0}
												<div class="text-xs text-slate-400 truncate">{run.models.join(", ")}</div>
											{/if}
										</td>
										<td class="py-2 pr-3">{reasonLabel(run.reason)}</td>
										<td class="py-2 pr-3">{run.teamName}</td>
										<td class="py-2 pr-3">{run.projectName}</td>
										<td class="py-2 pr-3">{run.workspaceName}</td>
										<td class="py-2 pr-3 text-right tabular-nums font-medium">{credits(run.credits)}</td>
									</tr>
								{:else}
									<tr>
										<td class="py-2 text-slate-500 dark:text-slate-400" colspan="6">No runs in this period.</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				<div>
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">{modelHeading}</h3>
					<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
						{#each summary.byModel as row (`${row.modelId ?? row.inferenceId ?? row.displayName}-${row.input1kTokens}-${row.output1kTokens}`)}
							<li class="flex items-start justify-between gap-4 py-2">
								<div>
									<p class="text-slate-800 dark:text-slate-100">
										{row.displayName}
										{#if row.providerSlug}
											<span class="text-slate-400">· {row.providerSlug}</span>
										{/if}
									</p>
									<p class="text-xs text-slate-500 dark:text-slate-400">{rateLabel(row)}</p>
								</div>
								<div class="text-right">
									<p class="tabular-nums font-medium">{credits(row.credits)}</p>
									<p class="text-xs text-slate-400">{row.runCount} runs</p>
								</div>
							</li>
						{:else}
							<li class="py-2 text-slate-500 dark:text-slate-400">No model spend in this period.</li>
						{/each}
					</ul>
				</div>
			{/if}
		{/if}
	</div>
</section>
