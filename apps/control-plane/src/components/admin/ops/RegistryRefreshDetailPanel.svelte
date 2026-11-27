<script lang="ts">
	import DetailFieldTable, { type DetailField } from "./DetailFieldTable.svelte";
	import { refreshOutcomeLabel } from "../../../lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema";

	interface Props {
		data: Record<string, unknown>;
		onOpenJson: (title: string, data: unknown) => void;
	}

	let { data, onOpenJson }: Props = $props();

	function asRecord(value: unknown): Record<string, unknown> | null {
		return value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: null;
	}

	function fmtTime(value: unknown): string | null {
		if (typeof value !== "string" || !value) return null;
		return new Date(value).toLocaleString();
	}

	function fmtPct(value: unknown): string {
		const n = Number(value ?? 0);
		return `${Math.round(n * 100)}%`;
	}

	function jsonLink(label: string, text: string, payload: unknown): DetailField {
		return {
			kind: "link",
			label,
			text,
			onclick: () => onOpenJson(label, payload),
		};
	}

	const cp = $derived(asRecord(data.controlPlane));
	const stats = $derived(asRecord(cp?.stats));

	const controlFields = $derived.by((): DetailField[] => {
		if (!cp) return [];
		const fields: DetailField[] = [
			{ kind: "text", label: "Job ID", value: String(cp._id ?? ""), mono: true },
			{ kind: "badge", label: "Status", value: String(cp.status ?? "unknown") },
			{ kind: "text", label: "Trigger", value: String(cp.trigger ?? "") },
			{
				kind: "text",
				label: "Sources",
				value:
					Array.isArray(cp.sourceNames) && cp.sourceNames.length > 0
						? cp.sourceNames.join(", ")
						: Array.isArray(cp.sources)
							? cp.sources.join(", ")
							: "",
			},
			{ kind: "text", label: "Progress", value: fmtPct(cp.progress) },
		];

		if (cp.currentStep) {
			fields.push({ kind: "text", label: "Current step", value: String(cp.currentStep) });
		}
		if (cp.errorMessage) {
			fields.push({ kind: "text", label: "Error", value: String(cp.errorMessage) });
		}

		fields.push(
			{ kind: "text", label: "Created", value: fmtTime(cp.createdAt) },
			{ kind: "text", label: "Started", value: fmtTime(cp.startedAt) },
			{ kind: "text", label: "Completed", value: fmtTime(cp.completedAt) },
		);

		if (stats) {
			fields.push(
				{ kind: "number", label: "Fetched from source", value: Number(stats.totalFetched ?? 0) },
				{ kind: "number", label: "Providers created", value: Number(stats.providersCreated ?? 0) },
				{ kind: "number", label: "Providers updated", value: Number(stats.providersUpdated ?? 0) },
				{ kind: "number", label: "Models created", value: Number(stats.modelsCreated ?? 0) },
				{ kind: "number", label: "Models updated", value: Number(stats.modelsUpdated ?? 0) },
				{ kind: "number", label: "Models skipped", value: Number(stats.modelsSkipped ?? 0) },
				{ kind: "number", label: "Endpoints fetched", value: Number(stats.endpointsFetched ?? 0) },
				{ kind: "number", label: "Endpoint errors", value: Number(stats.endpointsErrors ?? 0) },
				{
					kind: "number",
					label: "AA models matched",
					value: Number(stats.artificialAnalysisMatched ?? 0),
				},
			);
			if (Array.isArray(stats.errors) && stats.errors.length > 0) {
				fields.push(
					jsonLink("Ingest errors", `View ${stats.errors.length} error(s)`, stats.errors),
				);
			}
		}

		if (cp.stats) {
			fields.push(jsonLink("Full stats", "View stats JSON", cp.stats));
		}

		return fields;
	});

	type OutcomeKind = "created" | "updated" | "skipped" | "error";

	interface OutcomeRow {
		openRouterId: string;
		stagedModelId: string | null;
		providerSlug: string | null;
		outcome: OutcomeKind;
		phase: string;
		message: string | null;
		at: string;
	}

	const OUTCOME_TABS: Array<{ id: OutcomeKind; label: string }> = [
		{ id: "created", label: "Created" },
		{ id: "updated", label: "Updated" },
		{ id: "skipped", label: "Not updated" },
		{ id: "error", label: "Errors" },
	];
	const OUTCOME_LIMIT = 20;

	let outcomeTab = $state<OutcomeKind>("error");
	let outcomeRows = $state<OutcomeRow[]>([]);
	let outcomeTotal = $state(0);
	let outcomeOffset = $state(0);
	let outcomeLoading = $state(false);
	let outcomeError = $state<string | null>(null);
	let outcomeCounts = $state<Record<OutcomeKind, number>>({
		created: 0,
		updated: 0,
		skipped: 0,
		error: 0,
	});

	const jobId = $derived(typeof cp?._id === "string" ? cp._id : "");
	const legacyErrorCount = $derived(Array.isArray(stats?.errors) ? stats.errors.length : 0);
	const structuredOutcomeCount = $derived(
		outcomeCounts.created + outcomeCounts.updated + outcomeCounts.skipped + outcomeCounts.error,
	);
	const outcomePage = $derived(Math.floor(outcomeOffset / OUTCOME_LIMIT) + 1);
	const outcomeTotalPages = $derived(Math.max(1, Math.ceil(outcomeTotal / OUTCOME_LIMIT)));

	async function loadOutcomes() {
		if (!jobId) return;
		outcomeLoading = true;
		outcomeError = null;
		try {
			const params = new URLSearchParams({
				list: "outcomes",
				outcome: outcomeTab,
				limit: String(OUTCOME_LIMIT),
				offset: String(outcomeOffset),
			});
			const res = await fetch(
				`/api/admin/ops/registry-refresh-jobs/${jobId}?${params}`,
				{ credentials: "include" },
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const body = (await res.json()) as {
				outcomes: OutcomeRow[];
				total: number;
				counts: Record<OutcomeKind, number>;
			};
			outcomeRows = body.outcomes;
			outcomeTotal = body.total;
			outcomeCounts = body.counts;
		} catch (err) {
			outcomeError = err instanceof Error ? err.message : "Failed to load run outcomes";
		} finally {
			outcomeLoading = false;
		}
	}

	function selectOutcome(tab: OutcomeKind) {
		outcomeTab = tab;
		outcomeOffset = 0;
	}

	$effect(() => {
		const _ = jobId;
		const __ = outcomeTab;
		const ___ = outcomeOffset;
		const status = cp?.status;
		if (status !== "queued" && status !== "running") void loadOutcomes();
	});
</script>

{#if cp}
	<section class="space-y-3">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Control plane</h3>
		<DetailFieldTable fields={controlFields} />
	</section>

	<section class="space-y-3">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Models in this run</h3>
			{#if jobId && cp.status === "completed"}
				<a class="text-sm font-medium text-brand-600 hover:underline" href={`/app/admin/registry?tab=staged&runId=${encodeURIComponent(jobId)}`}>Review changes</a>
			{/if}
		</div>
		<div class="flex flex-wrap gap-2">
			{#each OUTCOME_TABS as tab (tab.id)}
				<button
					type="button"
					class="rounded-full px-3 py-1 text-xs font-medium {outcomeTab === tab.id
						? 'bg-brand-600 text-white'
						: 'bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-200'}"
					aria-pressed={outcomeTab === tab.id}
					onclick={() => selectOutcome(tab.id)}
				>
					{tab.label}
					<span class="tabular-nums opacity-80">({outcomeCounts[tab.id]})</span>
				</button>
			{/each}
		</div>

		{#if outcomeError}
			<p class="text-sm text-red-600 dark:text-red-400">{outcomeError}</p>
		{:else if outcomeLoading && outcomeRows.length === 0}
			<p class="text-sm text-slate-500">Loading models…</p>
		{:else if structuredOutcomeCount === 0 && legacyErrorCount > 0}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				This run was recorded before per-model outcomes. Use the ingest errors link above for the error strings.
			</p>
		{:else if structuredOutcomeCount === 0}
			<p class="text-sm text-slate-500">
				Per-model outcomes are stored for refresh runs started after this update.
			</p>
		{:else if outcomeRows.length === 0}
			<p class="text-sm text-slate-500">No models with this outcome.</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/50">
						<tr>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Model</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Provider</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Phase</th>
							<th class="px-3 py-2 text-left text-xs uppercase text-slate-500">Reason</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
						{#each outcomeRows as row (row.openRouterId + row.phase + row.at)}
							<tr>
								<td class="px-3 py-2">
									{#if row.stagedModelId}
										<a
											href={`/app/admin/registry?tab=staged&stagedModelId=${row.stagedModelId}`}
											class="font-mono text-xs text-brand-600 dark:text-brand-400 hover:underline"
										>
											{row.openRouterId}
										</a>
									{:else}
										<span class="font-mono text-xs">{row.openRouterId}</span>
									{/if}
								</td>
								<td class="px-3 py-2 text-xs">{row.providerSlug ?? "—"}</td>
								<td class="px-3 py-2 text-xs">{row.phase}</td>
								<td class="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
									{row.message ?? refreshOutcomeLabel(row.outcome)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if outcomeTotalPages > 1}
				<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
					<span>Page {outcomePage} of {outcomeTotalPages}</span>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={outcomePage <= 1}
							onclick={() => (outcomeOffset = Math.max(0, outcomeOffset - OUTCOME_LIMIT))}
							class="rounded border px-2 py-1 disabled:opacity-50"
						>
							Previous
						</button>
						<button
							type="button"
							disabled={outcomePage >= outcomeTotalPages}
							onclick={() => (outcomeOffset += OUTCOME_LIMIT)}
							class="rounded border px-2 py-1 disabled:opacity-50"
						>
							Next
						</button>
					</div>
				</div>
			{/if}
		{/if}
	</section>
{/if}
