<script lang="ts">
	import { onMount } from "svelte";
	import CapabilityBadges from "../shared/CapabilityBadges.svelte";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import AdminRegistryRefreshPanel from "./AdminRegistryRefreshPanel.svelte";
	import {
		parseAdminRegistryTab,
		type AdminRegistryTab,
	} from "../../lib/admin/registry-routes";

	interface Props {
		initialTab?: AdminRegistryTab;
		initialJobId?: string;
	}

	let { initialTab = "staged", initialJobId = "" }: Props = $props();

	interface StagedRow {
		id: string;
		displayName: string;
		identifier: string;
		providerName: string;
		providerSlug: string;
		status: string;
		dataQuality: string;
		inferenceId: string;
		hasInferenceModel: boolean;
		capabilities: string[];
		fetchedAt: string;
	}

	interface InferenceRow {
		id: string;
		inferenceId: string;
		name: string;
		status?: string;
		contextTokens: number;
		capabilities: string[];
		stagedModelId?: string;
		firstPromotedAt?: string;
		updatedAt?: string;
	}

	interface FieldDiff {
		path: string;
		existing: unknown;
		proposed: unknown;
	}

	interface PromotePreview {
		stagedModelId: string;
		inferenceId: string;
		mode: "create" | "update" | "unchanged";
		changes: FieldDiff[];
	}

	const LIMIT = 20;

	let activeTab = $state<AdminRegistryTab>(initialTab);

	let stagedModels = $state<StagedRow[]>([]);
	let stagedTotal = $state(0);
	let stagedOffset = $state(0);
	let stagedSearch = $state("");
	let stagedSearchInput = $state("");
	let stagedLoading = $state(true);
	let stagedError = $state<string | null>(null);
	let stagedCapabilityFilters = $state<string[]>([]);
	let stagedCapabilityCounts = $state<Record<string, number>>({});
	let stagedFiltersOpen = $state(true);

	let inferenceModels = $state<InferenceRow[]>([]);
	let inferenceTotal = $state(0);
	let inferenceOffset = $state(0);
	let inferenceSearch = $state("");
	let inferenceSearchInput = $state("");
	let inferenceLoading = $state(true);
	let inferenceError = $state<string | null>(null);
	let inferenceCapabilityFilters = $state<string[]>([]);
	let inferenceCapabilityCounts = $state<Record<string, number>>({});
	let inferenceFiltersOpen = $state(true);

	let selectedStagedIds = $state<Set<string>>(new Set());
	let selectedStagedRows = $state<Map<string, StagedRow>>(new Map());

	let promoteOpen = $state(false);
	let promotePreviews = $state<PromotePreview[]>([]);
	let promoteTargets = $state<StagedRow[]>([]);
	let promoteLoading = $state(false);
	let promoteSubmitting = $state(false);
	let promoteError = $state<string | null>(null);
	let promoteSuccess = $state<string | null>(null);

	let stagedPage = $derived(Math.floor(stagedOffset / LIMIT) + 1);
	let stagedTotalPages = $derived(Math.max(1, Math.ceil(stagedTotal / LIMIT)));
	let inferencePage = $derived(Math.floor(inferenceOffset / LIMIT) + 1);
	let inferenceTotalPages = $derived(Math.max(1, Math.ceil(inferenceTotal / LIMIT)));
	let selectedStagedCount = $derived(selectedStagedIds.size);
	let allStagedPageSelected = $derived(
		stagedModels.length > 0 && stagedModels.every((row) => selectedStagedIds.has(row.id)),
	);
	let promoteCreateCount = $derived(
		promotePreviews.filter((preview) => preview.mode === "create").length,
	);
	let promoteUpdateCount = $derived(
		promotePreviews.filter((preview) => preview.mode === "update").length,
	);
	let promoteUnchangedCount = $derived(
		promotePreviews.filter((preview) => preview.mode === "unchanged").length,
	);
	let promoteActionableCount = $derived(promoteCreateCount + promoteUpdateCount);
	let activeCapabilityFilters = $derived(
		activeTab === "staged" ? stagedCapabilityFilters : inferenceCapabilityFilters,
	);
	let activeCapabilityCounts = $derived(
		activeTab === "staged" ? stagedCapabilityCounts : inferenceCapabilityCounts,
	);
	let activeFiltersOpen = $derived(activeTab === "staged" ? stagedFiltersOpen : inferenceFiltersOpen);
	let activeTotal = $derived(activeTab === "staged" ? stagedTotal : inferenceTotal);
	let hasActiveCapabilityFilters = $derived(activeCapabilityFilters.length > 0);

	function setTab(next: AdminRegistryTab) {
		activeTab = next;
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.searchParams.set("tab", next);
		if (next !== "refresh") url.searchParams.delete("jobId");
		history.replaceState(null, "", url);
	}

	function syncTabFromUrl() {
		if (typeof window === "undefined") return;
		activeTab = parseAdminRegistryTab(window.location.search);
	}

	function formatJson(value: unknown): string {
		if (value === undefined) return "—";
		try {
			return JSON.stringify(value, null, 2);
		} catch {
			return String(value);
		}
	}

	function formatDateTime(dateStr: string | undefined): string {
		if (!dateStr) return "—";
		return new Date(dateStr).toLocaleString("en-US", {
			year: "numeric",
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	}

	function appendCapabilityParams(params: URLSearchParams, capabilities: string[]) {
		for (const cap of capabilities) params.append("capability", cap);
	}

	async function fetchStaged() {
		stagedLoading = true;
		stagedError = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(stagedOffset),
			});
			if (stagedSearch.trim()) params.set("search", stagedSearch.trim());
			appendCapabilityParams(params, stagedCapabilityFilters);
			const res = await fetch(`/api/admin/registry/staged-models?${params}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as {
				models: StagedRow[];
				total: number;
				capabilityCounts?: Record<string, number>;
			};
			stagedModels = data.models;
			stagedTotal = data.total;
			stagedCapabilityCounts = data.capabilityCounts ?? {};
		} catch (err) {
			stagedError = err instanceof Error ? err.message : "Failed to load staged models";
		} finally {
			stagedLoading = false;
		}
	}

	async function fetchInference() {
		inferenceLoading = true;
		inferenceError = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(inferenceOffset),
			});
			if (inferenceSearch.trim()) params.set("search", inferenceSearch.trim());
			appendCapabilityParams(params, inferenceCapabilityFilters);
			const res = await fetch(`/api/admin/registry/inference-models?${params}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as {
				models: InferenceRow[];
				total: number;
				capabilityCounts?: Record<string, number>;
			};
			inferenceModels = data.models;
			inferenceTotal = data.total;
			inferenceCapabilityCounts = data.capabilityCounts ?? {};
		} catch (err) {
			inferenceError = err instanceof Error ? err.message : "Failed to load inference models";
		} finally {
			inferenceLoading = false;
		}
	}

	function onStagedSearch() {
		stagedSearch = stagedSearchInput.trim();
		stagedOffset = 0;
	}

	function onInferenceSearch() {
		inferenceSearch = inferenceSearchInput.trim();
		inferenceOffset = 0;
	}

	function toggleStagedCapability(cap: string) {
		stagedCapabilityFilters = stagedCapabilityFilters.includes(cap)
			? stagedCapabilityFilters.filter((c) => c !== cap)
			: [...stagedCapabilityFilters, cap];
		stagedOffset = 0;
	}

	function toggleInferenceCapability(cap: string) {
		inferenceCapabilityFilters = inferenceCapabilityFilters.includes(cap)
			? inferenceCapabilityFilters.filter((c) => c !== cap)
			: [...inferenceCapabilityFilters, cap];
		inferenceOffset = 0;
	}

	function clearStagedCapabilityFilters() {
		stagedCapabilityFilters = [];
		stagedOffset = 0;
	}

	function clearInferenceCapabilityFilters() {
		inferenceCapabilityFilters = [];
		inferenceOffset = 0;
	}

	function toggleActiveCapability(cap: string) {
		if (activeTab === "staged") toggleStagedCapability(cap);
		else toggleInferenceCapability(cap);
	}

	function clearActiveCapabilityFilters() {
		if (activeTab === "staged") clearStagedCapabilityFilters();
		else clearInferenceCapabilityFilters();
	}

	function toggleActiveFiltersOpen() {
		if (activeTab === "staged") stagedFiltersOpen = !stagedFiltersOpen;
		else inferenceFiltersOpen = !inferenceFiltersOpen;
	}

	function toggleStagedSelection(row: StagedRow, checked: boolean) {
		const nextIds = new Set(selectedStagedIds);
		const nextRows = new Map(selectedStagedRows);
		if (checked) {
			nextIds.add(row.id);
			nextRows.set(row.id, row);
		} else {
			nextIds.delete(row.id);
			nextRows.delete(row.id);
		}
		selectedStagedIds = nextIds;
		selectedStagedRows = nextRows;
	}

	function toggleAllStagedPageSelected(checked: boolean) {
		const nextIds = new Set(selectedStagedIds);
		const nextRows = new Map(selectedStagedRows);
		for (const row of stagedModels) {
			if (checked) {
				nextIds.add(row.id);
				nextRows.set(row.id, row);
			} else {
				nextIds.delete(row.id);
				nextRows.delete(row.id);
			}
		}
		selectedStagedIds = nextIds;
		selectedStagedRows = nextRows;
	}

	function clearStagedSelection() {
		selectedStagedIds = new Set();
		selectedStagedRows = new Map();
	}

	function stagedRowById(id: string): StagedRow | undefined {
		return (
			promoteTargets.find((row) => row.id === id) ??
			selectedStagedRows.get(id) ??
			stagedModels.find((row) => row.id === id)
		);
	}

	async function fetchPromotePreview(stagedModelId: string): Promise<PromotePreview> {
		const res = await fetch(
			`/api/admin/registry/staged-models/${stagedModelId}/promote-preview`,
			{ credentials: "include" },
		);
		if (!res.ok) {
			const data = (await res.json().catch(() => ({}))) as Record<string, string>;
			throw new Error(data.error ?? `HTTP ${res.status}`);
		}
		const data = (await res.json()) as { preview: PromotePreview };
		return data.preview;
	}

	async function openPromote(rows: StagedRow | StagedRow[]) {
		const targets = Array.isArray(rows) ? rows : [rows];
		if (targets.length === 0) return;

		promoteTargets = targets;
		promotePreviews = [];
		promoteError = null;
		promoteSuccess = null;
		promoteOpen = true;
		promoteLoading = true;
		try {
			promotePreviews = await Promise.all(
				targets.map((row) => fetchPromotePreview(row.id)),
			);
		} catch (err) {
			promoteError = err instanceof Error ? err.message : "Failed to load promote preview";
		} finally {
			promoteLoading = false;
		}
	}

	function openPromoteSelected() {
		const targets = [...selectedStagedRows.values()];
		void openPromote(targets);
	}

	function closePromote() {
		promoteOpen = false;
		promoteTargets = [];
		promotePreviews = [];
		promoteError = null;
	}

	async function confirmPromote() {
		if (promoteTargets.length === 0) return;
		promoteSubmitting = true;
		promoteError = null;
		try {
			const results: Array<{ mode: string; inferenceId: string }> = [];
			for (const target of promoteTargets) {
				const res = await fetch(
					`/api/admin/registry/staged-models/${target.id}/promote`,
					{
						method: "POST",
						credentials: "include",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ confirm: true }),
					},
				);
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as Record<string, string>;
					throw new Error(
						`${target.displayName}: ${data.error ?? `HTTP ${res.status}`}`,
					);
				}
				const data = (await res.json()) as {
					result: { mode: string; inferenceId: string };
				};
				results.push(data.result);
			}

			const created = results.filter((result) => result.mode === "create").length;
			const updated = results.filter((result) => result.mode === "update").length;
			const unchanged = results.filter((result) => result.mode === "unchanged").length;

			if (results.length === 1) {
				const result = results[0];
				promoteSuccess = `Promoted to inference catalog (${result.mode}: ${result.inferenceId}).`;
			} else {
				const parts = [
					created ? `${created} created` : null,
					updated ? `${updated} updated` : null,
					unchanged ? `${unchanged} unchanged` : null,
				].filter(Boolean);
				promoteSuccess = `Promoted ${results.length} staged models (${parts.join(", ")}).`;
			}

			clearStagedSelection();
			closePromote();
			await Promise.all([fetchStaged(), fetchInference()]);
		} catch (err) {
			promoteError = err instanceof Error ? err.message : "Failed to promote models";
		} finally {
			promoteSubmitting = false;
		}
	}

	$effect(() => {
		const _ = stagedOffset;
		const __ = stagedSearch;
		const ___ = stagedCapabilityFilters;
		if (activeTab === "staged") fetchStaged();
	});

	$effect(() => {
		const _ = inferenceOffset;
		const __ = inferenceSearch;
		const ___ = inferenceCapabilityFilters;
		if (activeTab === "inference") fetchInference();
	});

	onMount(() => {
		syncTabFromUrl();
		const onPop = () => syncTabFromUrl();
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<div class="space-y-4">
	{#if promoteSuccess}
		<div class="rounded-md border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 px-4 py-3 text-sm text-green-800 dark:text-green-200">
			{promoteSuccess}
		</div>
	{/if}

	<div class="flex gap-2 border-b border-slate-200 dark:border-gray-700">
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'staged'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("staged")}
		>
			Staged models
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'inference'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("inference")}
		>
			Inference models
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'refresh'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("refresh")}
		>
			Registry refresh
		</button>
	</div>

	{#if activeTab === "refresh"}
		<AdminRegistryRefreshPanel {initialJobId} />
	{:else}

	<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
		<button
			type="button"
			class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
			aria-expanded={activeFiltersOpen}
			onclick={toggleActiveFiltersOpen}
		>
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Capability filters</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Counts reflect {activeTab === "staged" ? "staged" : "inference"} models matching your search
					{#if hasActiveCapabilityFilters}
						· {activeCapabilityFilters.length} filter{activeCapabilityFilters.length === 1 ? "" : "s"} active
					{/if}
				</p>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				{#if hasActiveCapabilityFilters}
					<button
						type="button"
						class="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
						onclick={(e) => {
							e.stopPropagation();
							clearActiveCapabilityFilters();
						}}
					>
						Clear filters
					</button>
				{/if}
				<svg
					class="w-5 h-5 text-slate-400 transition-transform {activeFiltersOpen ? 'rotate-180' : ''}"
					fill="none"
					stroke="currentColor"
					viewBox="0 0 24 24"
					aria-hidden="true"
				>
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
				</svg>
			</div>
		</button>
		{#if activeFiltersOpen}
			<div class="border-t border-slate-200 dark:border-gray-700 px-4 py-4">
				<CapabilityFilterTiers
					selected={activeCapabilityFilters}
					counts={activeCapabilityCounts}
					compact
					onToggle={toggleActiveCapability}
				/>
			</div>
		{/if}
	</section>

	{#if !((activeTab === "staged" && stagedLoading) || (activeTab === "inference" && inferenceLoading)) && Object.keys(activeCapabilityCounts).length > 0}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Showing <span class="font-medium text-slate-900 dark:text-white">{activeTotal}</span>
			{activeTab === "staged" ? "staged" : "inference"} model{activeTotal === 1 ? "" : "s"}
			{#if hasActiveCapabilityFilters}
				with {activeCapabilityFilters.join(" + ")}
			{/if}
		</p>
	{/if}

	{#if activeTab === "staged"}
		<div class="flex gap-2">
			<input
				type="search"
				placeholder="Search staged models..."
				bind:value={stagedSearchInput}
				onkeydown={(e) => e.key === "Enter" && onStagedSearch()}
				class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-slate-900 dark:text-white px-3 py-2 text-sm min-w-0 flex-1"
			/>
			<button
				type="button"
				onclick={onStagedSearch}
				class="shrink-0 px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700"
			>
				Search
			</button>
		</div>

		{#if stagedError}
			<p class="text-sm text-red-600 dark:text-red-400">{stagedError}</p>
		{:else if stagedLoading}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading staged models...</p>
		{:else if stagedModels.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{hasActiveCapabilityFilters || stagedSearch
					? "No staged models match your filters."
					: "No staged models found."}
			</p>
		{:else}
			{#if selectedStagedCount > 0}
				<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/30 px-4 py-3">
					<p class="text-sm text-brand-900 dark:text-brand-100">
						{selectedStagedCount} staged model{selectedStagedCount === 1 ? "" : "s"} selected
					</p>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={clearStagedSelection}
							class="px-3 py-1.5 rounded-md border border-slate-300 dark:border-gray-600 text-sm font-medium text-slate-700 dark:text-slate-300"
						>
							Clear selection
						</button>
						<button
							type="button"
							onclick={openPromoteSelected}
							class="px-3 py-1.5 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700"
						>
							Promote selected
						</button>
					</div>
				</div>
			{/if}

			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
					<thead class="bg-slate-50 dark:bg-gray-800">
						<tr>
							<th class="px-4 py-3 text-left">
								<input
									type="checkbox"
									checked={allStagedPageSelected}
									indeterminate={!allStagedPageSelected && stagedModels.some((row) => selectedStagedIds.has(row.id))}
									onchange={(e) => toggleAllStagedPageSelected(e.currentTarget.checked)}
									aria-label="Select all staged models on this page"
									class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
								/>
							</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Model</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Provider</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase min-w-48">Capabilities</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Inference ID</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Fetched</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">In catalog</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Actions</th>
						</tr>
					</thead>
					<tbody class="bg-white dark:bg-gray-900 divide-y divide-slate-200 dark:divide-gray-700">
						{#each stagedModels as row}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50 {selectedStagedIds.has(row.id) ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''}">
								<td class="px-4 py-3">
									<input
										type="checkbox"
										checked={selectedStagedIds.has(row.id)}
										onchange={(e) => toggleStagedSelection(row, e.currentTarget.checked)}
										aria-label="Select {row.displayName}"
										class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
									/>
								</td>
								<td class="px-4 py-3 text-sm text-slate-900 dark:text-white">
									<div class="font-medium">{row.displayName}</div>
									<div class="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
								</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.providerName}</td>
								<td class="px-4 py-3 text-sm">
									<CapabilityBadges capabilities={row.capabilities} />
								</td>
								<td class="px-4 py-3 text-sm font-mono text-slate-700 dark:text-slate-300">{row.inferenceId}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.status}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatDateTime(row.fetchedAt)}</td>
								<td class="px-4 py-3 text-sm">
									{#if row.hasInferenceModel}
										<span class="inline-flex rounded-full bg-green-100 dark:bg-green-900/40 px-2 py-0.5 text-xs text-green-800 dark:text-green-200">Yes</span>
									{:else}
										<span class="inline-flex rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-200">No</span>
									{/if}
								</td>
								<td class="px-4 py-3 text-sm">
									<button
										type="button"
										onclick={() => openPromote(row)}
										class="text-brand-600 dark:text-brand-400 hover:underline font-medium"
									>
										Promote
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if stagedTotalPages > 1}
				<div class="flex items-center justify-between text-sm">
					<p class="text-slate-500 dark:text-slate-400">
						Page {stagedPage} of {stagedTotalPages} ({stagedTotal} total)
					</p>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={stagedPage <= 1}
							onclick={() => (stagedOffset = Math.max(0, stagedOffset - LIMIT))}
							class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
						>
							Previous
						</button>
						<button
							type="button"
							disabled={stagedPage >= stagedTotalPages}
							onclick={() => (stagedOffset = stagedOffset + LIMIT)}
							class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
						>
							Next
						</button>
					</div>
				</div>
			{/if}
		{/if}
	{:else}
		<div class="flex gap-2">
			<input
				type="search"
				placeholder="Search inference models..."
				bind:value={inferenceSearchInput}
				onkeydown={(e) => e.key === "Enter" && onInferenceSearch()}
				class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-slate-900 dark:text-white px-3 py-2 text-sm min-w-0 flex-1"
			/>
			<button
				type="button"
				onclick={onInferenceSearch}
				class="shrink-0 px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700"
			>
				Search
			</button>
		</div>

		{#if inferenceError}
			<p class="text-sm text-red-600 dark:text-red-400">{inferenceError}</p>
		{:else if inferenceLoading}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading inference models...</p>
		{:else if inferenceModels.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{hasActiveCapabilityFilters || inferenceSearch
					? "No inference models match your filters."
					: "No inference models found."}
			</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
					<thead class="bg-slate-50 dark:bg-gray-800">
						<tr>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Name</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase min-w-48">Capabilities</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Inference ID</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Context</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">First promoted</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Last updated</th>
						</tr>
					</thead>
					<tbody class="bg-white dark:bg-gray-900 divide-y divide-slate-200 dark:divide-gray-700">
						{#each inferenceModels as row}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50">
								<td class="px-4 py-3 text-sm text-slate-900 dark:text-white">{row.name}</td>
								<td class="px-4 py-3 text-sm">
									<CapabilityBadges capabilities={row.capabilities} />
								</td>
								<td class="px-4 py-3 text-sm font-mono text-slate-700 dark:text-slate-300">{row.inferenceId}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.contextTokens.toLocaleString()}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.status ?? "—"}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatDateTime(row.firstPromotedAt)}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatDateTime(row.updatedAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if inferenceTotalPages > 1}
				<div class="flex items-center justify-between text-sm">
					<p class="text-slate-500 dark:text-slate-400">
						Page {inferencePage} of {inferenceTotalPages} ({inferenceTotal} total)
					</p>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={inferencePage <= 1}
							onclick={() => (inferenceOffset = Math.max(0, inferenceOffset - LIMIT))}
							class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
						>
							Previous
						</button>
						<button
							type="button"
							disabled={inferencePage >= inferenceTotalPages}
							onclick={() => (inferenceOffset = inferenceOffset + LIMIT)}
							class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
						>
							Next
						</button>
					</div>
				</div>
			{/if}
		{/if}
	{/if}
	{/if}
</div>

{#if promoteOpen}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 bg-black/50"
			aria-label="Close dialog"
			onclick={closePromote}
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="promote-title"
			class="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-lg bg-white dark:bg-gray-900 shadow-xl border border-slate-200 dark:border-gray-700 p-6"
		>
			<h2 id="promote-title" class="text-lg font-semibold text-slate-900 dark:text-white">
				{promoteTargets.length === 1 ? "Promote staged model" : `Promote ${promoteTargets.length} staged models`}
			</h2>
			{#if promoteTargets.length === 1}
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
					{promoteTargets[0].displayName} → <span class="font-mono">{promoteTargets[0].inferenceId}</span>
				</p>
			{:else if promotePreviews.length > 0}
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
					{promoteActionableCount} will be created or updated
					{#if promoteUnchangedCount > 0}
						· {promoteUnchangedCount} already match the inference catalog
					{/if}
				</p>
			{/if}

			{#if promoteLoading}
				<p class="mt-4 text-sm text-slate-500 dark:text-slate-400">Loading preview...</p>
			{:else if promoteError}
				<p class="mt-4 text-sm text-red-600 dark:text-red-400">{promoteError}</p>
			{:else if promotePreviews.length === 1}
				{@const promotePreview = promotePreviews[0]}
				{#if promotePreview.mode === "unchanged"}
					<p class="mt-4 text-sm text-slate-600 dark:text-slate-400">
						The inference catalog already matches this staged model. No changes are needed.
					</p>
				{:else if promotePreview.mode === "create"}
					<p class="mt-4 text-sm text-slate-600 dark:text-slate-400">
						This will create a new inference catalog entry with the fields below.
					</p>
					<div class="mt-4 space-y-3">
						{#each promotePreview.changes as change}
							<div class="rounded-md border border-slate-200 dark:border-gray-700 p-3">
								<p class="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">{change.path}</p>
								<pre class="mt-1 text-xs overflow-x-auto text-slate-800 dark:text-slate-200">{formatJson(change.proposed)}</pre>
							</div>
						{/each}
					</div>
				{:else}
					<p class="mt-4 text-sm text-amber-700 dark:text-amber-300">
						An inference model already exists. Review the changes below before updating.
					</p>
					<div class="mt-4 space-y-3">
						{#each promotePreview.changes as change}
							<div class="rounded-md border border-slate-200 dark:border-gray-700 p-3">
								<p class="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">{change.path}</p>
								<div class="mt-2 grid gap-3 md:grid-cols-2">
									<div>
										<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Current</p>
										<pre class="text-xs overflow-x-auto text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-gray-800 p-2 rounded">{formatJson(change.existing)}</pre>
									</div>
									<div>
										<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Proposed</p>
										<pre class="text-xs overflow-x-auto text-slate-800 dark:text-slate-200 bg-brand-50 dark:bg-brand-950/20 p-2 rounded">{formatJson(change.proposed)}</pre>
									</div>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			{:else if promotePreviews.length > 1}
				<div class="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
					<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-sm">
						<thead class="bg-slate-50 dark:bg-gray-800">
							<tr>
								<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Model</th>
								<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Inference ID</th>
								<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Action</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
							{#each promotePreviews as preview}
								{@const row = stagedRowById(preview.stagedModelId)}
								<tr>
									<td class="px-3 py-2 text-slate-900 dark:text-white">
										<div class="font-medium">{row?.displayName ?? preview.stagedModelId}</div>
										{#if row?.identifier}
											<div class="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
										{/if}
									</td>
									<td class="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{preview.inferenceId}</td>
									<td class="px-3 py-2">
										{#if preview.mode === "create"}
											<span class="inline-flex rounded-full bg-green-100 dark:bg-green-900/40 px-2 py-0.5 text-xs text-green-800 dark:text-green-200">Create</span>
										{:else if preview.mode === "update"}
											<span class="inline-flex rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-200">
												Update ({preview.changes.length} change{preview.changes.length === 1 ? "" : "s"})
											</span>
										{:else}
											<span class="inline-flex rounded-full bg-slate-100 dark:bg-gray-800 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">Unchanged</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

			<div class="mt-6 flex justify-end gap-3">
				<button
					type="button"
					onclick={closePromote}
					class="px-4 py-2 rounded-md border border-slate-300 dark:border-gray-600 text-sm font-medium text-slate-700 dark:text-slate-300"
				>
					Cancel
				</button>
				{#if promotePreviews.length > 0 && (promotePreviews.length === 1 ? promotePreviews[0].mode !== "unchanged" : promoteActionableCount > 0)}
					<button
						type="button"
						disabled={promoteSubmitting}
						onclick={confirmPromote}
						class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
					>
						{#if promoteSubmitting}
							Promoting...
						{:else if promotePreviews.length === 1}
							{promotePreviews[0].mode === "create" ? "Create inference model" : "Update inference model"}
						{:else}
							Promote {promotePreviews.length} model{promotePreviews.length === 1 ? "" : "s"}
						{/if}
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
