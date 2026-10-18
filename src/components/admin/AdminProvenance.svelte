<script lang="ts">
	import { onMount } from "svelte";
	import ProvenanceFields from "./ProvenanceFields.svelte";
	import {
		PRIMARY_SOURCE_LABELS,
		REFRESH_OUTCOME_LABELS,
		type ProvenanceField,
		type ProvenancePrimarySource,
	} from "../../lib/features/model-registry/workflows/catalog/provenance";

	interface ChartBar {
		key: string;
		label: string;
		count: number;
	}

	interface ProvenancePage {
		overview: {
			totals: {
				staged: number;
				openrouter: number;
				direct: number;
				unrecorded: number;
				withArtificialAnalysis: number;
				withDirectAlias: number;
				promoted: number;
			};
			charts: {
				primarySource: ChartBar[];
				dataQuality: ChartBar[];
				refreshOutcome: ChartBar[];
				freshness: ChartBar[];
			};
		};
		sources: Array<{
			id: string;
			name: string;
			slug: string;
			adapter: string;
			status: string;
			credentialSource: string;
			lastRefreshAt: string | null;
			lastRefreshJobId: string | null;
			modelsOwned: number;
			modelsAliased: number;
			artificialAnalysisMatches: number | null;
			lastJob: {
				id: string;
				status: string;
				modelsCreated: number;
				modelsUpdated: number;
				modelsSkipped: number;
				errorCount: number;
			} | null;
		}>;
		models: Array<{
			id: string;
			displayName: string;
			identifier: string;
			providerName: string;
			providerSlug: string;
			primarySource: ProvenancePrimarySource;
			directAlias: { connectionSlug: string; nativeId: string; fetchedAt: string | null } | null;
			dataQuality: string;
			lastRefresh: { at: string; outcome: string } | null;
			hasArtificialAnalysis: boolean;
			promoted: boolean;
			fields: ProvenanceField[];
		}>;
		total: number;
		limit: number;
		offset: number;
	}

	let page = $state<ProvenancePage | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let search = $state("");
	let primarySource = $state("");
	let dataQuality = $state("");
	let refreshOutcome = $state("");
	let offset = $state(0);
	let expandedId = $state<string | null>(null);

	const limit = 20;

	function readFiltersFromUrl() {
		const params = new URLSearchParams(window.location.search);
		search = params.get("search") ?? "";
		primarySource = params.get("primarySource") ?? "";
		dataQuality = params.get("dataQuality") ?? "";
		refreshOutcome = params.get("refreshOutcome") ?? "";
		const parsedOffset = Number(params.get("offset") ?? 0);
		offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? Math.trunc(parsedOffset) : 0;
	}

	function visibleQuery(): string {
		const params = new URLSearchParams();
		if (search.trim()) params.set("search", search.trim());
		if (primarySource) params.set("primarySource", primarySource);
		if (dataQuality) params.set("dataQuality", dataQuality);
		if (refreshOutcome) params.set("refreshOutcome", refreshOutcome);
		if (offset > 0) params.set("offset", String(offset));
		return params.toString();
	}

	async function load() {
		loading = true;
		error = null;
		const visible = visibleQuery();
		const apiQuery = new URLSearchParams(visible);
		apiQuery.set("limit", String(limit));
		window.history.replaceState(
			null,
			"",
			visible ? `/app/admin/provenance?${visible}` : "/app/admin/provenance",
		);
		try {
			const res = await fetch(`/api/admin/provenance?${apiQuery}`, { credentials: "include" });
			if (res.status === 404) {
				error = "Provenance is available to superadmins only.";
				page = null;
				return;
			}
			if (!res.ok) {
				error = "Could not load provenance.";
				page = null;
				return;
			}
			page = (await res.json()) as ProvenancePage;
			if (expandedId && !page.models.some((model) => model.id === expandedId)) {
				expandedId = null;
			}
		} catch {
			error = "Could not load provenance.";
			page = null;
		} finally {
			loading = false;
		}
	}

	function applyFilters() {
		offset = 0;
		void load();
	}

	function setPrimarySource(next: string) {
		primarySource = primarySource === next ? "" : next;
		applyFilters();
	}

	function clearFilters() {
		search = "";
		primarySource = "";
		dataQuality = "";
		refreshOutcome = "";
		applyFilters();
	}

	function pageBy(delta: number) {
		offset = Math.max(0, offset + delta);
		void load();
	}

	function fmtTime(value: string | null | undefined): string {
		if (!value) return "—";
		const parsed = new Date(value);
		if (Number.isNaN(parsed.getTime())) return "—";
		return parsed.toLocaleString();
	}

	function credentialLabel(source: string): string {
		if (source === "database") return "Key stored";
		if (source === "environment") return "Environment";
		if (source === "missing") return "Missing";
		return source;
	}

	function qualityLabel(value: string): string {
		if (value === "complete") return "Complete";
		if (value === "partial") return "Partial";
		if (value === "unverified") return "Unverified";
		return value;
	}

	function outcomeLabel(value: string): string {
		if (value in REFRESH_OUTCOME_LABELS) {
			return REFRESH_OUTCOME_LABELS[value as keyof typeof REFRESH_OUTCOME_LABELS];
		}
		return value;
	}

	function barWidth(count: number, items: ChartBar[]): string {
		const max = Math.max(1, ...items.map((item) => item.count));
		return `${Math.round((count / max) * 100)}%`;
	}

	function barClass(key: string): string {
		if (["error", "unrecorded", "never", "missing", "other"].includes(key)) {
			return "bg-amber-500 dark:bg-amber-400";
		}
		if (key === "complete" || key === "24h") return "bg-emerald-500 dark:bg-emerald-400";
		return "bg-brand-600 dark:bg-brand-400";
	}

	const rangeLabel = $derived.by(() => {
		if (!page || page.total === 0) return "0 models";
		const start = page.offset + 1;
		const end = Math.min(page.offset + page.models.length, page.total);
		return `${start}–${end} of ${page.total}`;
	});

	const summaryCards = $derived.by(() => {
		const totals = page?.overview.totals;
		if (!totals) return [];
		return [
			{ key: "", label: "Staged models", value: totals.staged },
			{ key: "openrouter", label: "OpenRouter-owned", value: totals.openrouter },
			{ key: "direct", label: "Direct-only", value: totals.direct },
			{ key: "unrecorded", label: "Unrecorded", value: totals.unrecorded },
			{ key: "", label: "Artificial Analysis", value: totals.withArtificialAnalysis },
			{ key: "", label: "Direct alias", value: totals.withDirectAlias },
			{ key: "", label: "Promoted", value: totals.promoted },
		];
	});

	onMount(() => {
		readFiltersFromUrl();
		void load();
	});
</script>

<div class="space-y-8">
	{#if error}
		<div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
			<p>{error}</p>
			<button type="button" class="mt-2 font-medium underline" onclick={() => load()}>Retry</button>
		</div>
	{/if}

	<section class="space-y-3" aria-label="Catalog summary">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Catalog</h2>
		{#if loading && !page}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading provenance…</p>
		{:else if page}
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
				{#each summaryCards as card (card.label)}
					{#if card.key}
						<button
							type="button"
							class="rounded-lg border px-3 py-3 text-left transition-colors
								{primarySource === card.key
								? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-950/40'
								: 'border-slate-200 bg-white hover:border-slate-300 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600'}"
							aria-pressed={primarySource === card.key}
							onclick={() => setPrimarySource(card.key)}
						>
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{card.label}</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{card.value}</p>
						</button>
					{:else}
						<div class="rounded-lg border border-slate-200 bg-white px-3 py-3 dark:border-gray-700 dark:bg-gray-900">
							<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{card.label}</p>
							<p class="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{card.value}</p>
						</div>
					{/if}
				{/each}
			</div>
		{/if}
	</section>

	{#if page}
		<section class="grid gap-4 lg:grid-cols-2" aria-label="Provenance charts">
			{#each [
				{ title: "Primary source", items: page.overview.charts.primarySource },
				{ title: "Data quality", items: page.overview.charts.dataQuality },
				{ title: "Last refresh", items: page.overview.charts.refreshOutcome },
				{ title: "Freshness", items: page.overview.charts.freshness },
			] as chart (chart.title)}
				<div class="rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{chart.title}</h2>
					<ul class="mt-3 space-y-2">
						{#each chart.items as item (item.key)}
							<li>
								<div class="flex items-baseline justify-between gap-3 text-sm">
									<span class="text-slate-700 dark:text-slate-300">{item.label}</span>
									<span class="tabular-nums text-slate-900 dark:text-white">{item.count}</span>
								</div>
								<div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800" role="presentation">
									<div
										class="h-2 rounded-full {barClass(item.key)}"
										style="width: {barWidth(item.count, chart.items)}"
									></div>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</section>

		<section class="space-y-3" aria-label="Provider sources">
			<div class="flex flex-wrap items-end justify-between gap-2">
				<div>
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Sources</h2>
					<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
						OpenRouter and Artificial Analysis counts are catalog-wide. A direct source owns models whose canonical row came from that connection, and aliases models that OpenRouter now owns.
					</p>
				</div>
				<a href="/app/admin/providers" class="text-sm text-brand-600 hover:underline dark:text-brand-400">Provider sources</a>
			</div>
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/60">
						<tr>
							{#each ["Source", "Adapter", "Status", "Credentials", "Last refresh", "Owns", "Alias only", "AA matches", "Latest job"] as heading}
								<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{heading}</th>
							{/each}
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 bg-white dark:divide-gray-700 dark:bg-gray-900">
						{#if page.sources.length === 0}
							<tr>
								<td colspan="9" class="px-3 py-6 text-slate-500 dark:text-slate-400">No provider sources configured.</td>
							</tr>
						{/if}
						{#each page.sources as source (source.id)}
							<tr>
								<td class="px-3 py-2">
									<p class="font-medium text-slate-900 dark:text-white">{source.name}</p>
									<p class="font-mono text-xs text-slate-500 dark:text-slate-400">{source.slug}</p>
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{source.adapter}</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{source.status}</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{credentialLabel(source.credentialSource)}</td>
								<td class="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">{fmtTime(source.lastRefreshAt)}</td>
								<td class="px-3 py-2 tabular-nums text-slate-900 dark:text-white">{source.modelsOwned}</td>
								<td class="px-3 py-2 tabular-nums text-slate-900 dark:text-white">{source.modelsAliased}</td>
								<td class="px-3 py-2 tabular-nums text-slate-900 dark:text-white">
									{source.artificialAnalysisMatches == null ? "—" : source.artificialAnalysisMatches}
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">
									{#if source.lastJob && source.lastRefreshJobId}
										<a
											href={`/app/admin/jobs?runId=${source.lastRefreshJobId}`}
											class="text-brand-600 hover:underline dark:text-brand-400"
										>
											{source.lastJob.status}
										</a>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											{source.lastJob.modelsCreated} created · {source.lastJob.modelsUpdated} updated
											{#if source.lastJob.errorCount > 0}
												· {source.lastJob.errorCount} errors
											{/if}
										</p>
									{:else}
										—
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="space-y-3" aria-label="Staged models">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Models</h2>
					<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
						Filters apply to this table. The charts above stay on the full catalog.
					</p>
				</div>
				<p class="text-sm tabular-nums text-slate-500 dark:text-slate-400">{rangeLabel}</p>
			</div>

			<form
				class="flex flex-wrap items-end gap-3"
				onsubmit={(event) => {
					event.preventDefault();
					applyFilters();
				}}
			>
				<label class="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
					Search
					<input
						bind:value={search}
						class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
						placeholder="Name, id, or native id"
					/>
				</label>
				<label class="flex flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
					Primary source
					<select
						bind:value={primarySource}
						onchange={applyFilters}
						class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
					>
						<option value="">All</option>
						{#each Object.entries(PRIMARY_SOURCE_LABELS) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
				<label class="flex flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
					Data quality
					<select
						bind:value={dataQuality}
						onchange={applyFilters}
						class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
					>
						<option value="">All</option>
						<option value="complete">Complete</option>
						<option value="partial">Partial</option>
						<option value="unverified">Unverified</option>
					</select>
				</label>
				<label class="flex flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
					Last refresh
					<select
						bind:value={refreshOutcome}
						onchange={applyFilters}
						class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
					>
						<option value="">All</option>
						{#each Object.entries(REFRESH_OUTCOME_LABELS) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
				<button
					type="submit"
					class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
				>
					Apply
				</button>
				<button
					type="button"
					class="rounded-md px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-gray-800"
					onclick={clearFilters}
				>
					Clear
				</button>
			</form>

			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full text-sm">
					<thead class="bg-slate-50 dark:bg-gray-800/60">
						<tr>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Model</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Provider</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Primary source</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Direct alias</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Data quality</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Last refresh</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">AA</th>
							<th class="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Promoted</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 bg-white dark:divide-gray-700 dark:bg-gray-900">
						{#if page.models.length === 0}
							<tr>
								<td colspan="8" class="px-3 py-6 text-slate-500 dark:text-slate-400">No staged models match these filters.</td>
							</tr>
						{/if}
						{#each page.models as model (model.id)}
							<tr class="align-top">
								<td class="px-3 py-2">
									<button
										type="button"
										class="text-left font-medium text-brand-600 hover:underline dark:text-brand-400"
										aria-expanded={expandedId === model.id}
										onclick={() => (expandedId = expandedId === model.id ? null : model.id)}
									>
										{model.displayName}
									</button>
									<p class="font-mono text-xs text-slate-500 dark:text-slate-400">{model.identifier}</p>
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">
									{model.providerName}
									{#if model.providerSlug}
										<span class="block font-mono text-xs text-slate-500 dark:text-slate-400">{model.providerSlug}</span>
									{/if}
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{PRIMARY_SOURCE_LABELS[model.primarySource]}</td>
								<td class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300">
									{#if model.directAlias}
										{model.directAlias.connectionSlug}
										<span class="block">{model.directAlias.nativeId}</span>
									{:else}
										—
									{/if}
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{qualityLabel(model.dataQuality)}</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">
									{#if model.lastRefresh}
										{outcomeLabel(model.lastRefresh.outcome)}
										<span class="block text-xs text-slate-500 dark:text-slate-400">{fmtTime(model.lastRefresh.at)}</span>
									{:else}
										Never
									{/if}
								</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{model.hasArtificialAnalysis ? "Yes" : "No"}</td>
								<td class="px-3 py-2 text-slate-700 dark:text-slate-300">{model.promoted ? "Yes" : "No"}</td>
							</tr>
							{#if expandedId === model.id}
								<tr>
									<td colspan="8" class="bg-slate-50 px-3 py-3 dark:bg-gray-950">
										<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
											<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Field provenance</p>
											<a
												href={`/app/admin/registry?tab=staged&stagedModelId=${model.id}`}
												class="text-sm text-brand-600 hover:underline dark:text-brand-400"
											>
												Open in registry
											</a>
										</div>
										<ProvenanceFields fields={model.fields} />
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>

			<div class="flex items-center justify-end gap-2">
				<button
					type="button"
					class="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40 dark:border-gray-600"
					disabled={offset <= 0 || loading}
					onclick={() => pageBy(-limit)}
				>
					Previous
				</button>
				<button
					type="button"
					class="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40 dark:border-gray-600"
					disabled={!page || offset + page.models.length >= page.total || loading}
					onclick={() => pageBy(limit)}
				>
					Next
				</button>
			</div>
		</section>
	{/if}
</div>
