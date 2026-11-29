<script lang="ts">
	import { onMount } from "svelte";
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

	interface ScoringRow {
		inferenceId: string;
		name: string;
		providerSlug: string;
		status: string;
		costPer1k: number | null;
		contextWindow: number | null;
		releasedAt: string | null;
		computedScore: number;
		finalScore: number;
		manualBoost: number;
		categoryRank: number | null;
	}

	const LIMIT = 25;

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
	let models = $state<ScoringRow[]>([]);
	let total = $state(0);
	let offset = $state(0);
	let loading = $state(true);
	let saving = $state(false);
	let recomputing = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let boostDraft = $state<Record<string, string>>({});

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
		loading = true;
		error = null;
		const params = new URLSearchParams({
			limit: String(LIMIT),
			offset: String(offset),
		});
		if (search.trim()) params.set("q", search.trim());
		if (category) params.set("category", category);
		const res = await fetch(`/api/admin/scoring/models?${params.toString()}`, {
			credentials: "include",
		});
		if (!res.ok) throw new Error("Failed to load scored models");
		const data = (await res.json()) as { models: ScoringRow[]; total: number };
		models = data.models;
		total = data.total;
		boostDraft = Object.fromEntries(data.models.map((m) => [m.inferenceId, String(m.manualBoost)]));
		loading = false;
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
		void loadModels().catch((err: unknown) => {
			error = err instanceof Error ? err.message : "Failed to load models";
			loading = false;
		});
	}

	function setCategory(next: string): void {
		category = next;
		offset = 0;
		void loadModels().catch((err: unknown) => {
			error = err instanceof Error ? err.message : "Failed to load models";
			loading = false;
		});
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
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Scoring profile</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Weights must sum to 1. Manual boost (0–100) is added after the computed score so you can pin a model to the top.
					{#if profile}
						Current version {profile.version}.
					{/if}
				</p>
			</div>
			<div class="flex gap-2">
				<button type="button" class="btn btn--ghost text-sm" disabled={saving || !weightsValid} onclick={() => void saveProfile()}>
					{saving ? "Saving…" : "Save weights"}
				</button>
				<button type="button" class="btn btn--primary text-sm" disabled={recomputing} onclick={() => void recompute()}>
					{recomputing ? "Recalculating…" : "Recalculate scores"}
				</button>
			</div>
		</div>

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
				placeholder="Search models or providers"
				bind:value={searchInput}
				onkeydown={(e) => {
					if (e.key === "Enter") applySearch();
				}}
			/>
			<button type="button" class="btn btn--ghost text-sm" onclick={applySearch}>Search</button>
			<select
				class="input text-sm w-auto"
				value={category}
				onchange={(e) => setCategory((e.currentTarget as HTMLSelectElement).value)}
			>
				<option value="">All categories</option>
				{#each categories as cat (cat.id)}
					<option value={cat.id}>{cat.label}</option>
				{/each}
			</select>
			<p class="text-xs text-slate-500 dark:text-slate-400 ml-auto">
				{total} model{total === 1 ? "" : "s"}
			</p>
		</div>

		<div class="overflow-x-auto">
			<table class="min-w-full text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/60 text-left text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
					<tr>
						<th class="px-4 py-2 font-medium">Model</th>
						<th class="px-4 py-2 font-medium">Provider</th>
						{#if category}
							<th class="px-4 py-2 font-medium">Rank</th>
						{/if}
						<th class="px-4 py-2 font-medium">Computed</th>
						<th class="px-4 py-2 font-medium">Boost</th>
						<th class="px-4 py-2 font-medium">Final</th>
						<th class="px-4 py-2 font-medium">Cost/1K</th>
						<th class="px-4 py-2 font-medium">Context</th>
						<th class="px-4 py-2 font-medium">Released</th>
					</tr>
				</thead>
				<tbody>
					{#if loading}
						<tr>
							<td class="px-4 py-6 text-slate-500" colspan="9">Loading scores…</td>
						</tr>
					{:else if models.length === 0}
						<tr>
							<td class="px-4 py-6 text-slate-500" colspan="9">No models match these filters.</td>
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
								<td class="px-4 py-2">{fmt(row.computedScore)}</td>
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
