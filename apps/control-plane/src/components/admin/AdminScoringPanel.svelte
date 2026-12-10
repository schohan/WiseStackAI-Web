<script lang="ts">
	import { onMount } from "svelte";
	import {
		SCORING_LIST_SORT_ORDERS,
		type ScoringListSortField,
		type ScoringListSortOrder,
	} from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import type { ScoringListRow } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.service";
	interface ScoringWeights {
		leaderboardScores: number;
		cost: number;
		contextWindow: number;
		generalPerformance: number;
		recency: number;
	}

	interface ScoringProfile {
		version: number;
		topN: number;
		recencyHalfLifeDays: number;
		weights: ScoringWeights;
	}

	interface CategoryOption {
		id: string;
		label: string;
	}

	const LIMIT = 25;
	const columns = [
		{ field: "name", label: "Model" },
		{ field: "providerSlug", label: "Provider" },
		{ field: "categoryRank", label: "Rank" },
		{ field: "computedScore", label: "Computed" },
		{ field: "coverage", label: "Data" },
		{ field: "manualBoost", label: "Boost" },
		{ field: "finalScore", label: "Final" },
		{ field: "costPer1k", label: "Cost/1K" },
		{ field: "contextWindow", label: "Context" },
		{ field: "releasedAt", label: "Released" },
	] satisfies Array<{ field: ScoringListSortField; label: string }>;

	let profile = $state<ScoringProfile | null>(null);
	let weights = $state<ScoringWeights>({
		leaderboardScores: 0.4,
		cost: 0.2,
		contextWindow: 0.15,
		generalPerformance: 0.15,
		recency: 0.1,
	});
	let topN = $state(10);
	let recencyHalfLifeDays = $state(180);
	let categories = $state<CategoryOption[]>([]);
	let category = $state("");
	let searchInput = $state("");
	let search = $state("");
	let models = $state<ScoringListRow[]>([]);
	let total = $state(0);
	let measured = $state(0);
	let offset = $state(0);
	let loading = $state(true);
	let saving = $state(false);
	let recomputing = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let boostDraft = $state<Record<string, string>>({});
	let helpOpen = $state(false);
	let sort = $state<{ field: ScoringListSortField; order: ScoringListSortOrder } | null>(null);
	let modelsRequest = 0;

	const weightSum = $derived(
		weights.leaderboardScores +
			weights.cost +
			weights.contextWindow +
			weights.generalPerformance +
			weights.recency,
	);
	const weightsValid = $derived(Math.abs(weightSum - 1) < 0.001);
	const page = $derived(Math.floor(offset / LIMIT) + 1);
	const pageCount = $derived(Math.max(1, Math.ceil(total / LIMIT)));
	const sortField = $derived(sort?.field ?? (category ? "categoryRank" : "finalScore"));
	const sortOrder = $derived(sort?.order ?? SCORING_LIST_SORT_ORDERS[sortField]);
	const visibleColumns = $derived(columns.filter(({ field }) => field !== "categoryRank" || category));

	function fmt(n: number | null, digits = 2): string {
		if (n == null) return "—";
		return n.toFixed(digits);
	}

	function fmtDate(iso: string | null): string {
		if (!iso) return "—";
		const d = new Date(iso);
		return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
	}

	async function loadProfile(): Promise<void> {
		const res = await fetch("/api/admin/scoring/profile", { credentials: "include" });
		if (!res.ok) throw new Error("Failed to load scoring profile");
		const data = (await res.json()) as {
			profile: ScoringProfile;
			categories: CategoryOption[];
		};
		profile = data.profile;
		weights = { ...data.profile.weights };
		topN = data.profile.topN;
		recencyHalfLifeDays = data.profile.recencyHalfLifeDays;
		categories = data.categories ?? [];
	}

	async function loadModels(): Promise<void> {
		const request = ++modelsRequest;
		loading = true;
		error = null;
		const params = new URLSearchParams({
			limit: String(LIMIT),
			offset: String(offset),
		});
		if (search.trim()) params.set("q", search.trim());
		if (category) params.set("category", category);
		if (sort) {
			params.set("sort", sort.field);
			params.set("order", sort.order);
		}
		try {
			const res = await fetch(`/api/admin/scoring/models?${params.toString()}`, { credentials: "include" });
			if (!res.ok) throw new Error("Failed to load scored models");
			const data = (await res.json()) as { models: ScoringListRow[]; total: number; measured: number };
			if (request !== modelsRequest) return;
			models = data.models;
			total = data.total;
			measured = data.measured ?? 0;
			boostDraft = Object.fromEntries(data.models.map((m) => [m.inferenceId, String(m.manualBoost)]));
		} catch (err) {
			if (request !== modelsRequest) return;
			error = err instanceof Error ? err.message : "Failed to load scored models";
			models = [];
			total = 0;
			measured = 0;
		} finally {
			if (request === modelsRequest) loading = false;
		}
	}

	async function saveProfile(): Promise<void> {
		if (!weightsValid) return;
		saving = true;
		error = null;
		notice = null;
		try {
			const res = await fetch("/api/admin/scoring/profile", {
				method: "PUT",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					weights: {
						leaderboardScores: Number(weights.leaderboardScores),
						cost: Number(weights.cost),
						contextWindow: Number(weights.contextWindow),
						generalPerformance: Number(weights.generalPerformance),
						recency: Number(weights.recency),
					},
					topN: Number(topN),
					recencyHalfLifeDays: Number(recencyHalfLifeDays),
				}),
			});
			const data = (await res.json()) as { profile?: ScoringProfile; error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to save profile");
			if (data.profile) {
				profile = data.profile;
				weights = { ...data.profile.weights };
			}
			notice = "Weights saved. Recalculate scores to apply them to the catalog.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save profile";
		} finally {
			saving = false;
		}
	}

	async function recompute(): Promise<void> {
		recomputing = true;
		error = null;
		notice = null;
		try {
			const res = await fetch("/api/admin/scoring/recompute", {
				method: "POST",
				credentials: "include",
			});
			const data = (await res.json()) as {
				updated?: number;
				durationMs?: number;
				error?: string;
			};
			if (!res.ok) throw new Error(data.error ?? "Recalculate failed");
			notice = `Updated ${data.updated ?? 0} models in ${data.durationMs ?? 0}ms.`;
			await loadModels();
		} catch (err) {
			error = err instanceof Error ? err.message : "Recalculate failed";
		} finally {
			recomputing = false;
		}
	}

	async function saveBoost(inferenceId: string): Promise<void> {
		const raw = boostDraft[inferenceId];
		const value = Number(raw);
		if (!Number.isFinite(value)) {
			error = "Manual boost must be a number";
			return;
		}
		error = null;
		notice = null;
		try {
			const res = await fetch("/api/admin/scoring/models", {
				method: "PATCH",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ inferenceId, manualBoost: value }),
			});
			const data = (await res.json()) as { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to save boost");
			notice = `Manual boost saved for ${inferenceId}. Scores recalculated.`;
			await loadModels();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save boost";
		}
	}

	function applySearch(): void {
		search = searchInput;
		offset = 0;
		void loadModels();
	}

	function setCategory(next: string): void {
		category = next;
		if (!next && sort?.field === "categoryRank") sort = null;
		offset = 0;
		void loadModels();
	}

	function toggleSort(field: ScoringListSortField): void {
		const order = field === sortField ? (sortOrder === "asc" ? "desc" : "asc") : SCORING_LIST_SORT_ORDERS[field];
		sort = { field, order };
		offset = 0;
		void loadModels();
	}

	onMount(() => {
		void (async () => {
			try {
				await loadProfile();
				await loadModels();
			} catch (err) {
				error = err instanceof Error ? err.message : "Failed to load scoring data";
				loading = false;
			}
		})();
	});
</script>

<div class="space-y-6">
	<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
		<div class="flex flex-wrap items-start justify-between gap-3 mb-4">
			<div>
				<div class="flex items-center gap-1">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Scoring profile</h2>
					<button
						type="button"
						class="inline-flex items-center justify-center rounded-full p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
						aria-label="How model scoring works"
						aria-expanded={helpOpen}
						aria-controls="registry-scoring-help"
						title="How model scoring works"
						onclick={() => (helpOpen = !helpOpen)}
					>
						<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
						</svg>
					</button>
				</div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Weights must sum to 1.
					{#if profile}
						Current version {profile.version}.
					{/if}
				</p>
			</div>
			<div class="flex gap-2">
				<button aria-busy={saving} type="button" class="btn btn--ghost text-sm" disabled={saving || !weightsValid} onclick={() => void saveProfile()}>
					{saving ? "Saving…" : "Save weights"}
				</button>
				<button aria-busy={recomputing} type="button" class="btn btn--primary text-sm" disabled={recomputing} onclick={() => void recompute()}>
					{recomputing ? "Recalculating…" : "Recalculate scores"}
				</button>
			</div>
		</div>

		<section id="registry-scoring-help" aria-labelledby="registry-scoring-help-title" hidden={!helpOpen} class="mb-4 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-800/60 dark:text-slate-300">
			<h3 id="registry-scoring-help-title" class="font-semibold text-slate-900 dark:text-white">How model scoring works</h3>
			<p><strong>Computed score.</strong> WiseStack compares models within each capability category. It scales five inputs from 0 to 1, multiplies each by its profile weight, then multiplies the sum by 100. Lower cost earns more points. The recency half-life controls how quickly the recency input falls as a model ages.</p>
			<ul class="list-disc space-y-1 pl-5">
				<li><strong>Leaderboard scores:</strong> each category benchmark is turned into a percentile within the category, then averaged, so benchmarks on different scales mix fairly.</li>
				<li><strong>General performance:</strong> the Artificial Analysis Intelligence Index, as a percentile. It is never also counted as a category benchmark.</li>
				<li><strong>Cost and context window:</strong> log scale, clipped at the 5th and 95th percentile so one extreme model does not squash the rest. Free models get the best cost.</li>
			</ul>
			<p><strong>Missing data.</strong> A missing benchmark or Intelligence Index counts as the 25th percentile, not average, so an unmeasured model cannot outrank measured ones on price alone. The Data column shows how much quality data a model has. A missing price or context window takes the category median.</p>
			<p><strong>Quick Compare results.</strong> When customers pick a winner in a live Quick Compare, the winner gains points in that category and the other candidates lose some, up to 10 points either way. Few compares move the score only a little.</p>
			<p><strong>Final score and rank.</strong> The final score adds the manual boost of 0–100 points to the computed score, so it can exceed 100. The Computed and Final columns show the model’s best category score. Rank shows its position in the selected category. Sorting changes the display order only.</p>
			<p><strong>Where WiseStack uses it.</strong> Category rankings help shortlist candidates for Quick Compare, example shortlists, and the model-finder API. Quick Compare results and project benchmarks come from running the selected models on your inputs. Top N sets the default size of a ranked shortlist.</p>
		</section>

		<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Leaderboard scores
				<input class="mt-1 w-full input" type="number" min="0" max="1" step="0.05" bind:value={weights.leaderboardScores} />
			</label>
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Cost (cheaper better)
				<input class="mt-1 w-full input" type="number" min="0" max="1" step="0.05" bind:value={weights.cost} />
			</label>
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Context window
				<input class="mt-1 w-full input" type="number" min="0" max="1" step="0.05" bind:value={weights.contextWindow} />
			</label>
			<label class="text-xs text-slate-600 dark:text-slate-300">
				General performance
				<input class="mt-1 w-full input" type="number" min="0" max="1" step="0.05" bind:value={weights.generalPerformance} />
			</label>
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Recency
				<input class="mt-1 w-full input" type="number" min="0" max="1" step="0.05" bind:value={weights.recency} />
			</label>
		</div>
		<p class="mt-2 text-xs {weightsValid ? 'text-slate-500 dark:text-slate-400' : 'text-red-600 dark:text-red-400'}">
			Sum: {weightSum.toFixed(3)} {weightsValid ? "" : "(must equal 1.000)"}
		</p>
		<div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Top N
				<input class="mt-1 w-full input" type="number" min="1" max="50" bind:value={topN} />
			</label>
			<label class="text-xs text-slate-600 dark:text-slate-300">
				Recency half-life (days)
				<input class="mt-1 w-full input" type="number" min="1" bind:value={recencyHalfLifeDays} />
			</label>
		</div>
	</section>

	{#if error}
		<div class="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-200">
			{error}
		</div>
	{/if}
	{#if notice}
		<div class="rounded-md border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 px-4 py-3 text-sm text-green-800 dark:text-green-200">
			{notice}
		</div>
	{/if}

	<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
		<div class="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-gray-700">
			<input
				class="input text-sm flex-1 min-w-[12rem]"
				aria-label="Search models or providers"
				placeholder="Search models or providers"
				bind:value={searchInput}
				onkeydown={(e) => {
					if (e.key === "Enter") applySearch();
				}}
			/>
			<button type="button" class="btn btn--ghost text-sm" onclick={applySearch}>Search</button>
			<select
				class="input text-sm w-auto"
				aria-label="Scoring category"
				value={category}
				onchange={(e) => setCategory((e.currentTarget as HTMLSelectElement).value)}
			>
				<option value="">All categories</option>
				{#each categories as cat (cat.id)}
					<option value={cat.id}>{cat.label}</option>
				{/each}
			</select>
			<p class="text-xs text-slate-500 dark:text-slate-400 ml-auto">
				{total} model{total === 1 ? "" : "s"}{#if total > 0} · {measured} with benchmark data{/if}
			</p>
		</div>

		<div class="overflow-x-auto">
			<table class="min-w-full text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/60 text-left text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
					<tr>
						{#each visibleColumns as column (column.field)}
							<th scope="col" class="px-4 py-2 font-medium" aria-sort={column.field === sortField ? (sortOrder === "asc" ? "ascending" : "descending") : undefined}>
								<button type="button" class="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-800 dark:hover:text-slate-200 {column.field === sortField ? 'text-brand-600 dark:text-brand-400' : ''}" onclick={() => toggleSort(column.field)}>
									{column.label}
									<span class="text-[10px]" aria-hidden="true">{column.field === sortField ? (sortOrder === "asc" ? "▲" : "▼") : "↕"}</span>
								</button>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#if loading}
						<tr>
							<td class="px-4 py-6 text-slate-500" colspan={visibleColumns.length}>Loading scores…</td>
						</tr>
					{:else if models.length === 0}
						<tr>
							<td class="px-4 py-6 text-slate-500" colspan={visibleColumns.length}>{error ? "Scores unavailable." : "No models match these filters."}</td>
						</tr>
					{:else}
						{#each models as row (row.inferenceId)}
							<tr class="border-t border-slate-100 dark:border-gray-800">
								<td class="px-4 py-2">
									<div class="font-medium text-slate-900 dark:text-white">{row.name}</div>
									<div class="text-xs text-slate-500">{row.inferenceId}</div>
								</td>
								<td class="px-4 py-2 text-slate-600 dark:text-slate-300">{row.providerSlug}</td>
								{#if category}
									<td class="px-4 py-2">{row.categoryRank ?? "—"}</td>
								{/if}
								<td class="px-4 py-2">
									{fmt(row.computedScore)}
									{#if row.evidence}
										<div class="text-xs {row.evidence > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}" title="Points from Quick Compare winners">
											{row.evidence > 0 ? "+" : ""}{fmt(row.evidence, 1)} QC
										</div>
									{/if}
								</td>
								<td class="px-4 py-2 text-xs" title="Share of quality inputs (category benchmarks, Intelligence Index) with real data">
									{#if row.coverage >= 1}
										<span class="text-emerald-700 dark:text-emerald-400">Full</span>
									{:else if row.coverage > 0}
										<span class="text-slate-700 dark:text-slate-300">Partial</span>
									{:else}
										<span class="text-slate-400">None</span>
									{/if}
								</td>
								<td class="px-4 py-2">
									<div class="flex items-center gap-1">
										<input
											class="input w-20 text-sm"
											type="number"
											min="0"
											max="100"
											bind:value={boostDraft[row.inferenceId]}
										/>
										<button
											type="button"
											class="btn btn--ghost text-xs"
											onclick={() => void saveBoost(row.inferenceId)}
										>
											Set
										</button>
									</div>
								</td>
								<td class="px-4 py-2 font-medium">{fmt(row.finalScore)}</td>
								<td class="px-4 py-2">{fmt(row.costPer1k, 4)}</td>
								<td class="px-4 py-2">{row.contextWindow?.toLocaleString() ?? "—"}</td>
								<td class="px-4 py-2">{fmtDate(row.releasedAt)}</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>

		{#if total > LIMIT}
			<div class="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-gray-700 text-sm">
				<button
					type="button"
					class="btn btn--ghost text-sm"
					disabled={offset === 0}
					onclick={() => {
						offset = Math.max(0, offset - LIMIT);
						void loadModels();
					}}
				>
					Previous
				</button>
				<span class="text-slate-500">Page {page} of {pageCount}</span>
				<button
					type="button"
					class="btn btn--ghost text-sm"
					disabled={offset + LIMIT >= total}
					onclick={() => {
						offset += LIMIT;
						void loadModels();
					}}
				>
					Next
				</button>
			</div>
		{/if}
	</section>
</div>
