<script lang="ts">
	import { onMount } from "svelte";
	import CapabilityBadges from "../shared/CapabilityBadges.svelte";
	import FilterPanel from "../shared/FilterPanel.svelte";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import AdminProviders from "./AdminProviders.svelte";
	import AdminScoringPanel from "./AdminScoringPanel.svelte";
	import AdminRegistryModelDetailPanel from "./AdminRegistryModelDetailPanel.svelte";
	import JsonDetailModal from "./ops/JsonDetailModal.svelte";
	import { refreshOutcomeLabel } from "../../lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema";
	import {
		parseAdminRegistryTab,
		type AdminRegistryTab,
	} from "../../lib/admin/registry-routes";

	interface Props {
		initialTab?: AdminRegistryTab;
		initialStagedModelId?: string;
		initialInferenceRef?: string;
		initialSourceId?: string;
		initialRunId?: string;
	}

	let {
		initialTab = "staged",
		initialStagedModelId = "",
		initialInferenceRef = "",
		initialSourceId = "",
		initialRunId = "",
	}: Props = $props();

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
		sourceName?: string;
		importRunId?: string;
		reviewState: "new" | "update" | "blocked" | "unchanged";
		reviewBlocker?: string;
		lastRefresh?: LastRefresh;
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

	interface ProviderCapabilityCount {
		label: string;
		count: number;
	}

	interface ProviderGroup {
		providerPrefix: string;
		providerLabel: string;
		count: number;
		capabilities: ProviderCapabilityCount[];
	}

	interface LastRefresh {
		jobId: string;
		at: string;
		outcome: "created" | "updated" | "skipped" | "error";
	}

	interface FieldDiff {
		path: string;
		existing: unknown;
		proposed: unknown;
	}

	interface PromotePreview {
		revision: string;
		stagedModelId: string;
		inferenceId: string;
		mode: "create" | "update" | "unchanged";
		changes: FieldDiff[];
	}

	interface BulkPromoteSkippedRow {
		stagedModelId: string;
		displayName: string;
		inferenceId?: string;
		code: string;
		message: string;
	}

	interface BulkPromotePreview {
		candidates: Array<{ stagedModelId: string; displayName: string; inferenceId: string; mode: "create" | "update" }>;
		revisions: Record<string, string>;
		totalMatching: number;
		promotable: number;
		unchanged: number;
		skipped: BulkPromoteSkippedRow[];
		summary: { create: number; update: number; unchanged: number };
	}

	type InferenceSortField = "name" | "updatedAt" | "firstPromotedAt";

	type StagedSortField =
		| "displayName"
		| "providerName"
		| "inferenceId"
		| "status"
		| "fetchedAt"
		| "hasInferenceModel";

	const STAGED_TABLE_HEADERS: Array<{ field: StagedSortField; label: string }> = [
		{ field: "displayName", label: "Model" },
		{ field: "providerName", label: "Model creator" },
		{ field: "inferenceId", label: "Inference ID" },
		{ field: "status", label: "Status" },
		{ field: "fetchedAt", label: "Fetched" },

	];

	const INFERENCE_SORT_HEADERS: Array<{ field: InferenceSortField; label: string }> = [
		{ field: "name", label: "Name" },
		{ field: "firstPromotedAt", label: "First promoted" },
		{ field: "updatedAt", label: "Last updated" },
	];

	const LIMIT = 20;

	let activeTab = $state<AdminRegistryTab>(initialTab);

	let stagedModels = $state<StagedRow[]>([]);
	let stagedTotal = $state(0);
	let stagedPromotableCount = $state(0);
	let stagedRequest = 0;
	let stagedOffset = $state(0);
	let stagedSearch = $state("");
	let stagedSearchInput = $state("");
	let stagedLoading = $state(true);
	let stagedError = $state<string | null>(null);
	let stagedCapabilityFilters = $state<string[]>([]);
	let stagedCapabilityCounts = $state<Record<string, number>>({});
	let stagedProviderFilter = $state("");
	let stagedSourceId = $state(initialSourceId);
	let stagedRunId = $state(initialRunId);
	let stagedReview = $state("pending");
	let sources = $state<Array<{ id: string; name: string }>>([]);

	const reviewLabels = {
		new: "New model",
		update: "Update to live model",
		blocked: "Blocked",
		unchanged: "Up to date",
	};

	function updateReviewScope() {
		stagedOffset = 0;
		clearStagedSelection();
		const url = new URL(window.location.href);
		for (const [key, value] of [["sourceId", stagedSourceId], ["runId", stagedRunId]]) {
			if (value) url.searchParams.set(key, value);
			else url.searchParams.delete(key);
		}
		history.replaceState(null, "", url);
	}

	let stagedProviderOptions = $state<Array<{ slug: string; name: string; count: number }>>([]);
	let stagedSortField = $state<StagedSortField>("displayName");
	let stagedSortOrder = $state<"asc" | "desc">("asc");

	let inferenceModels = $state<InferenceRow[]>([]);
	let inferenceTotal = $state(0);
	let inferenceOffset = $state(0);
	let inferenceSearch = $state("");
	let inferenceSearchInput = $state("");
	let inferenceLoading = $state(false);
	let inferenceError = $state<string | null>(null);
	let providerGroups = $state<ProviderGroup[]>([]);
	let providerModelTotal = $state(0);
	let providerGroupsLoading = $state(true);
	let providerGroupsError = $state<string | null>(null);
	let expandedProvider = $state<string | null>(null);
	let providerCapability = $state<string | null>(null);
	let inferenceCapabilityFilters = $state<string[]>([]);
	let inferenceCapabilityCounts = $state<Record<string, number>>({});
	let inferenceProviderFilter = $state("");
	let inferenceProviderOptions = $state<
		Array<{ providerPrefix: string; providerLabel: string; count: number }>
	>([]);
	let inferenceSortField = $state<InferenceSortField>("updatedAt");
	let inferenceSortOrder = $state<"asc" | "desc">("desc");

	let stagedFetchedFrom = $state("");
	let stagedFetchedTo = $state("");

	let selectedStagedIds = $state<Set<string>>(new Set());
	let selectedStagedRows = $state<Map<string, StagedRow>>(new Map());

	let promoteOpen = $state(false);
	let promotePreviews = $state<PromotePreview[]>([]);
	let promoteTargets = $state<Array<Pick<StagedRow, "id" | "displayName" | "inferenceId">>>([]);
	let promoteLoading = $state(false);
	let promoteSubmitting = $state(false);
	let promoteError = $state<string | null>(null);
	let promoteSuccess = $state<string | null>(null);
	let demoteTarget = $state<Pick<StagedRow, "id" | "displayName" | "inferenceId"> | null>(null);
	let demoteSubmitting = $state(false);
	let demoteError = $state<string | null>(null);

	let bulkPromoteOpen = $state(false);
	let bulkPromotePreview = $state<BulkPromotePreview | null>(null);
	let bulkPromoteFilters: Record<string, unknown> = {};
	let bulkPromoteLoading = $state(false);
	let bulkPromoteSubmitting = $state(false);
	let bulkPromoteError = $state<string | null>(null);
	let bulkPromoteShowSkipped = $state(false);

	let detailOpen = $state(false);
	let detailLoading = $state(false);
	let detailTitle = $state("");
	let detailData = $state<Record<string, unknown> | null>(null);

	let jsonModalOpen = $state(false);
	let jsonModalTitle = $state("");
	let jsonModalData = $state<unknown>(null);

	function openJsonModal(title: string, data: unknown) {
		jsonModalTitle = title;
		jsonModalData = data;
		jsonModalOpen = true;
	}

	function closeJsonModal() {
		jsonModalOpen = false;
	}

	let stagedPage = $derived(Math.floor(stagedOffset / LIMIT) + 1);
	let stagedTotalPages = $derived(Math.max(1, Math.ceil(stagedTotal / LIMIT)));
	let inferencePage = $derived(Math.floor(inferenceOffset / LIMIT) + 1);
	let inferenceTotalPages = $derived(Math.max(1, Math.ceil(inferenceTotal / LIMIT)));
	let selectedStagedCount = $derived(selectedStagedIds.size);
	let allStagedPageSelected = $derived(
		stagedModels.some(canPromote) && stagedModels.filter(canPromote).every((row) => selectedStagedIds.has(row.id)),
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
	let hasActiveCapabilityFilters = $derived(stagedCapabilityFilters.length > 0);
	let hasActiveInferenceCapabilityFilters = $derived(inferenceCapabilityFilters.length > 0);
	let stagedFilterCount = $derived(
		stagedCapabilityFilters.length +
		[stagedProviderFilter, stagedSourceId, stagedRunId, stagedFetchedFrom, stagedFetchedTo].filter(Boolean).length +
		Number(stagedReview !== "pending"),
	);
	let hasActiveStagedFilters = $derived(stagedFilterCount > 0);
	let stagedProviderFilterLabel = $derived(
		stagedProviderOptions.find((provider) => provider.slug === stagedProviderFilter)?.name ??
			stagedProviderFilter,
	);
	let stagedProviderSelectOptions = $derived(
		stagedProviderOptions.map((provider) => ({
			value: provider.slug,
			label: provider.name,
			count: provider.count,
		})),
	);
	let hasActiveInferenceFilters = $derived(
		hasActiveInferenceCapabilityFilters || inferenceProviderFilter.length > 0,
	);
	let inferenceFilterCount = $derived(
		inferenceCapabilityFilters.length + (inferenceProviderFilter ? 1 : 0),
	);
	let inferenceProviderFilterLabel = $derived(
		inferenceProviderOptions.find(
			(provider) => provider.providerPrefix === inferenceProviderFilter,
		)?.providerLabel ?? inferenceProviderFilter,
	);
	let inferenceProviderSelectOptions = $derived(
		[...inferenceProviderOptions]
			.sort(
				(a, b) =>
					a.providerLabel.localeCompare(b.providerLabel) ||
					a.providerPrefix.localeCompare(b.providerPrefix),
			)
			.map((provider) => ({
				value: provider.providerPrefix,
				label: provider.providerLabel,
				count: provider.count,
			})),
	);
	let bulkPromoteActionableCount = $derived(bulkPromotePreview?.promotable ?? 0);

	function stagedSortAria(
		field: StagedSortField,
	): "ascending" | "descending" | "none" {
		if (stagedSortField !== field) return "none";
		return stagedSortOrder === "asc" ? "ascending" : "descending";
	}

	function buildStagedFilterBody(): Record<string, unknown> {
		const body: Record<string, unknown> = { review: stagedReview };
		if (stagedSourceId) body.sourceId = stagedSourceId;
		if (stagedRunId) body.runId = stagedRunId;
		if (stagedFetchedFrom) body.fetchedFrom = stagedFetchedFrom;
		if (stagedFetchedTo) body.fetchedTo = stagedFetchedTo;
		if (stagedSearch.trim()) body.search = stagedSearch.trim();
		if (stagedCapabilityFilters.length) body.capabilities = stagedCapabilityFilters;
		if (stagedProviderFilter) body.provider = stagedProviderFilter;
		return body;
	}

	function setTab(next: AdminRegistryTab) {
		if (detailOpen) {
			detailOpen = false;
			detailData = null;
		}
		activeTab = next;
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.searchParams.set("tab", next);
		url.searchParams.delete("jobId");
		if (next !== "staged") url.searchParams.delete("stagedModelId");
		if (next !== "inference") url.searchParams.delete("inferenceRef");
		history.replaceState(null, "", url);
	}

	function setStagedModelIdInUrl(stagedModelId: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (stagedModelId) url.searchParams.set("stagedModelId", stagedModelId);
		else url.searchParams.delete("stagedModelId");
		history.replaceState(null, "", url);
	}

	function setInferenceRefInUrl(inferenceRef: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (inferenceRef) url.searchParams.set("inferenceRef", inferenceRef);
		else url.searchParams.delete("inferenceRef");
		history.replaceState(null, "", url);
	}

	async function openStagedDetail(stagedModelId: string) {
		detailTitle = "Staged model";
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		setStagedModelIdInUrl(stagedModelId);
		try {
			const res = await fetch(`/api/admin/registry/staged-models/${stagedModelId}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { model: Record<string, unknown> };
			detailData = data.model;
			detailTitle = String(data.model.displayName ?? "Staged model");
		} catch (err) {
			detailData = {
				error: err instanceof Error ? err.message : "Failed to load staged model",
			};
		} finally {
			detailLoading = false;
		}
	}

	async function openInferenceDetail(inferenceRef: string) {
		detailTitle = "Inference model";
		detailOpen = true;
		detailLoading = true;
		detailData = null;
		setInferenceRefInUrl(inferenceRef);
		try {
			const qs = new URLSearchParams({ ref: inferenceRef });
			const res = await fetch(`/api/admin/registry/inference-models/by-ref?${qs}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { model: Record<string, unknown> };
			detailData = data.model;
			detailTitle = String(data.model.name ?? "Inference model");
		} catch (err) {
			detailData = {
				error: err instanceof Error ? err.message : "Failed to load inference model",
			};
		} finally {
			detailLoading = false;
		}
	}

	function closeDetail() {
		detailOpen = false;
		if (activeTab === "staged") setStagedModelIdInUrl(null);
		else if (activeTab === "inference") setInferenceRefInUrl(null);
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
		const request = ++stagedRequest;
		stagedLoading = true;
		stagedError = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(stagedOffset),
			});
			if (stagedSearch.trim()) params.set("search", stagedSearch.trim());
			params.set("review", stagedReview);
			if (stagedSourceId) params.set("sourceId", stagedSourceId);
			if (stagedRunId) params.set("runId", stagedRunId);
			if (stagedFetchedFrom) params.set("fetchedFrom", stagedFetchedFrom);
			if (stagedFetchedTo) params.set("fetchedTo", stagedFetchedTo);
			appendCapabilityParams(params, stagedCapabilityFilters);
			if (stagedProviderFilter) params.set("provider", stagedProviderFilter);
			params.set("sort", stagedSortField);
			params.set("order", stagedSortOrder);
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
				promotableCount?: number;
				capabilityCounts?: Record<string, number>;
				providerOptions?: Array<{ slug: string; name: string; count: number }>;
			};
			if (request !== stagedRequest) return;
			stagedModels = data.models;
			stagedTotal = data.total;
			stagedPromotableCount = data.promotableCount ?? 0;
			stagedCapabilityCounts = data.capabilityCounts ?? {};
			stagedProviderOptions = data.providerOptions ?? [];
		} catch (err) {
			if (request === stagedRequest) {
				stagedError = err instanceof Error ? err.message : "Failed to load staged models";
			}
		} finally {
			if (request === stagedRequest) stagedLoading = false;
		}
	}

	async function fetchProviderGroups() {
		providerGroupsLoading = true;
		providerGroupsError = null;
		try {
			const params = new URLSearchParams({ view: "groups" });
			if (inferenceSearch.trim()) params.set("search", inferenceSearch.trim());
			if (inferenceProviderFilter) params.set("providerPrefix", inferenceProviderFilter);
			appendCapabilityParams(params, inferenceCapabilityFilters);
			const res = await fetch(`/api/admin/registry/inference-models?${params}`, {
				credentials: "include",
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as {
				providers: ProviderGroup[];
				providerOptions?: Array<{
					providerPrefix: string;
					providerLabel: string;
					count: number;
				}>;
				totalModels: number;
				capabilityCounts?: Record<string, number>;
			};
			providerGroups = data.providers;
			providerModelTotal = data.totalModels;
			inferenceCapabilityCounts = data.capabilityCounts ?? {};
			inferenceProviderOptions =
				data.providerOptions ??
				data.providers.map((group) => ({
					providerPrefix: group.providerPrefix,
					providerLabel: group.providerLabel,
					count: group.count,
				}));
			if (
				expandedProvider &&
				!providerGroups.some((group) => group.providerPrefix === expandedProvider)
			) {
				expandedProvider = null;
				providerCapability = null;
				inferenceModels = [];
				inferenceTotal = 0;
			}
		} catch (err) {
			providerGroupsError =
				err instanceof Error ? err.message : "Failed to load inference providers";
		} finally {
			providerGroupsLoading = false;
		}
	}

	async function fetchInference() {
		const provider = expandedProvider;
		if (!provider) return;
		inferenceLoading = true;
		inferenceError = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(inferenceOffset),
				providerPrefix: provider,
				sort: inferenceSortField,
				order: inferenceSortOrder,
			});
			if (inferenceSearch.trim()) params.set("search", inferenceSearch.trim());
			appendCapabilityParams(params, inferenceCapabilityFilters);
			if (providerCapability) params.append("capability", providerCapability);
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
			};
			if (expandedProvider !== provider) return;
			inferenceModels = data.models;
			inferenceTotal = data.total;
		} catch (err) {
			inferenceError = err instanceof Error ? err.message : "Failed to load inference models";
		} finally {
			inferenceLoading = false;
		}
	}

	async function reloadInference() {
		await fetchProviderGroups();
		if (expandedProvider) await fetchInference();
	}

	function onStagedSearch() {
		stagedSearch = stagedSearchInput.trim();
		stagedOffset = 0;
	}

	function toggleStagedSort(field: StagedSortField) {
		if (stagedSortField === field) {
			stagedSortOrder = stagedSortOrder === "asc" ? "desc" : "asc";
		} else {
			stagedSortField = field;
			stagedSortOrder = "asc";
		}
		stagedOffset = 0;
	}

	function onInferenceSearch() {
		inferenceSearch = inferenceSearchInput.trim();
		inferenceOffset = 0;
		expandedProvider = null;
		providerCapability = null;
		inferenceModels = [];
		inferenceTotal = 0;
	}

	function toggleInferenceProvider(prefix: string) {
		if (expandedProvider === prefix) {
			expandedProvider = null;
			providerCapability = null;
			inferenceModels = [];
			inferenceTotal = 0;
			return;
		}
		expandedProvider = prefix;
		providerCapability = null;
		inferenceOffset = 0;
	}

	function toggleProviderCapability(prefix: string, label: string) {
		if (expandedProvider !== prefix) {
			expandedProvider = prefix;
			providerCapability = label;
			inferenceOffset = 0;
			return;
		}
		providerCapability = providerCapability === label ? null : label;
		inferenceOffset = 0;
	}

	function toggleInferenceCapability(cap: string) {
		inferenceCapabilityFilters = inferenceCapabilityFilters.includes(cap)
			? inferenceCapabilityFilters.filter((c) => c !== cap)
			: [...inferenceCapabilityFilters, cap];
		inferenceOffset = 0;
	}

	function setInferenceProvider(prefix: string) {
		inferenceProviderFilter = prefix;
		inferenceOffset = 0;
		if (prefix && expandedProvider && expandedProvider !== prefix) {
			expandedProvider = null;
			providerCapability = null;
			inferenceModels = [];
			inferenceTotal = 0;
		}
	}

	function clearInferenceFilters() {
		inferenceCapabilityFilters = [];
		inferenceProviderFilter = "";
		inferenceOffset = 0;
	}

	function toggleInferenceSort(field: InferenceSortField) {
		if (inferenceSortField === field) {
			inferenceSortOrder = inferenceSortOrder === "asc" ? "desc" : "asc";
		} else {
			inferenceSortField = field;
			inferenceSortOrder = field === "name" ? "asc" : "desc";
		}
		inferenceOffset = 0;
	}

	function inferenceSortAria(field: InferenceSortField): "ascending" | "descending" | "none" {
		if (inferenceSortField !== field) return "none";
		return inferenceSortOrder === "asc" ? "ascending" : "descending";
	}

	function shortJobId(jobId: string): string {
		return jobId.length > 8 ? jobId.slice(-8) : jobId;
	}

	function toggleStagedCapability(cap: string) {
		stagedCapabilityFilters = stagedCapabilityFilters.includes(cap)
			? stagedCapabilityFilters.filter((c) => c !== cap)
			: [...stagedCapabilityFilters, cap];
		stagedOffset = 0;
	}

	function setStagedProvider(slug: string) {
		stagedProviderFilter = slug;
		stagedOffset = 0;
	}

	function clearStagedFilters() {
		stagedCapabilityFilters = [];
		stagedProviderFilter = "";
		stagedSourceId = "";
		stagedRunId = "";
		stagedFetchedFrom = "";
		stagedFetchedTo = "";
		stagedReview = "pending";
		updateReviewScope();
	}

	function canPromote(row: StagedRow): boolean {
		return row.reviewState === "new" || row.reviewState === "update";
	}

	function toggleStagedSelection(row: StagedRow, checked: boolean) {
		if (checked && !canPromote(row)) return;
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
		for (const row of stagedModels.filter(canPromote)) {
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

	function stagedRowById(id: string): (Pick<StagedRow, "displayName"> & { identifier?: string }) | undefined {
		return (
			selectedStagedRows.get(id) ??
			stagedModels.find((row) => row.id === id) ??
			promoteTargets.find((row) => row.id === id)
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

	async function openPromote(rows: Pick<StagedRow, "id" | "displayName" | "inferenceId"> | StagedRow[]) {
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

	function openDemote(row: Pick<StagedRow, "id" | "displayName" | "inferenceId">) {
		demoteTarget = row;
		demoteError = null;
		demoteSubmitting = false;
		promoteSuccess = null;
	}

	function closeDemote() {
		if (demoteSubmitting) return;
		demoteTarget = null;
		demoteError = null;
	}

	async function confirmDemote() {
		if (!demoteTarget) return;
		const target = demoteTarget;
		demoteSubmitting = true;
		demoteError = null;
		try {
			const res = await fetch(
				`/api/admin/registry/staged-models/${target.id}/demote`,
				{
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ confirm: true }),
				},
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { result: { inferenceId: string } };
			promoteSuccess = `Removed ${target.displayName} (${data.result.inferenceId}) from inference. The staged model is unchanged.`;
			demoteTarget = null;
			await Promise.all([fetchStaged(), reloadInference()]);
		} catch (err) {
			demoteError = err instanceof Error ? err.message : "Failed to demote model";
		} finally {
			demoteSubmitting = false;
		}
	}

	async function confirmPromote() {
		if (promoteTargets.length === 0) return;
		promoteSubmitting = true;
		promoteError = null;
		try {
			const results: Array<{ mode: string; inferenceId: string }> = [];
			for (const target of promoteTargets) {
				const preview = promotePreviews.find((item) => item.stagedModelId === target.id);
				if (!preview || preview.mode === "unchanged") continue;
				const res = await fetch(
					`/api/admin/registry/staged-models/${target.id}/promote`,
					{
						method: "POST",
						credentials: "include",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ confirm: true, revision: preview.revision }),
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
			await Promise.all([fetchStaged(), reloadInference()]);
		} catch (err) {
			promoteError = err instanceof Error ? err.message : "Failed to promote models";
		} finally {
			promoteSubmitting = false;
		}
	}

	async function openBulkPromoteAll() {
		bulkPromoteFilters = buildStagedFilterBody();
		bulkPromoteOpen = true;
		bulkPromotePreview = null;
		bulkPromoteError = null;
		bulkPromoteShowSkipped = false;
		bulkPromoteLoading = true;
		promoteSuccess = null;
		try {
			const res = await fetch("/api/admin/registry/staged-models/promote-bulk-preview", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(bulkPromoteFilters),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { preview: BulkPromotePreview };
			bulkPromotePreview = data.preview;
		} catch (err) {
			bulkPromoteError =
				err instanceof Error ? err.message : "Failed to load bulk promote preview";
		} finally {
			bulkPromoteLoading = false;
		}
	}

	function closeBulkPromote() {
		bulkPromoteOpen = false;
		bulkPromotePreview = null;
		bulkPromoteError = null;
		bulkPromoteShowSkipped = false;
	}

	async function confirmBulkPromote() {
		if (!bulkPromotePreview || bulkPromoteActionableCount === 0) return;
		bulkPromoteSubmitting = true;
		bulkPromoteError = null;
		try {
			const res = await fetch("/api/admin/registry/staged-models/promote-bulk", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ confirm: true, ...bulkPromoteFilters, revisions: bulkPromotePreview.revisions }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as {
				result: {
					succeeded: { created: number; updated: number; unchanged: number };
					failed: Array<{ displayName: string; message: string }>;
					skipped: BulkPromoteSkippedRow[];
				};
			};
			const { succeeded, failed, skipped } = data.result;
			const parts = [
				succeeded.created ? `${succeeded.created} created` : null,
				succeeded.updated ? `${succeeded.updated} updated` : null,
				succeeded.unchanged ? `${succeeded.unchanged} unchanged` : null,
			].filter(Boolean);

			let message = `Bulk promote complete (${parts.join(", ") || "no changes"}).`;
			if (skipped.length > 0) {
				message += ` ${skipped.length} invalid model${skipped.length === 1 ? "" : "s"} skipped.`;
			}
			if (failed.length > 0) {
				message += ` ${failed.length} failed: ${failed.map((f) => f.displayName).join(", ")}.`;
			}
			promoteSuccess = message;

			closeBulkPromote();
			clearStagedSelection();
			await Promise.all([fetchStaged(), reloadInference()]);
		} catch (err) {
			bulkPromoteError =
				err instanceof Error ? err.message : "Failed to promote matching models";
		} finally {
			bulkPromoteSubmitting = false;
		}
	}

	$effect(() => {
		const _ = stagedOffset;
		const __ = stagedSearch;
		const ___ = stagedCapabilityFilters;
		const ________ = stagedProviderFilter;
		const ____ = stagedSortField;
		const _____ = stagedSortOrder;
		const ______ = stagedFetchedFrom;
		const _______ = stagedFetchedTo;
		if (activeTab === "staged") fetchStaged();
	});

	$effect(() => {
		const _ = inferenceSearch;
		const __ = inferenceCapabilityFilters;
		const ___ = inferenceProviderFilter;
		if (activeTab === "inference") void fetchProviderGroups();
	});

	$effect(() => {
		const _ = inferenceOffset;
		const __ = expandedProvider;
		const ___ = providerCapability;
		const ____ = inferenceSortField;
		const _____ = inferenceSortOrder;
		const ______ = inferenceSearch;
		const _______ = inferenceCapabilityFilters;
		if (activeTab === "inference" && expandedProvider) void fetchInference();
	});

	onMount(() => {
		void fetch("/api/admin/provider-connections").then(async (response) => {
			if (response.ok) sources = (await response.json()).connections ?? [];
		}).catch(() => {});

		syncTabFromUrl();
		const onPop = () => syncTabFromUrl();
		window.addEventListener("popstate", onPop);
		if (initialStagedModelId && activeTab === "staged") {
			void openStagedDetail(initialStagedModelId);
		} else if (initialInferenceRef && activeTab === "inference") {
			void openInferenceDetail(initialInferenceRef);
		}
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<div class="space-y-4">
	{#snippet providerSelect(
		id: string,
		selected: string,
		options: Array<{ value: string; label: string; count: number }>,
		onChange: (value: string) => void,
	)}
		<div class="max-w-sm">
			<label for={id} class="form-label">Model creator</label>
			<select
				{id}
				class="form-select"
				value={selected}
				onchange={(event) => onChange(event.currentTarget.value)}
			>
				<option value="">All creators</option>
				{#each options as option (option.value)}
					<option value={option.value}>{option.label} ({option.count})</option>
				{/each}
			</select>
		</div>
	{/snippet}

	{#if promoteSuccess}
		<div class="rounded-md border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 px-4 py-3 text-sm text-green-800 dark:text-green-200">
			{promoteSuccess}
		</div>
	{/if}

	<div class="flex flex-wrap gap-2 border-b border-slate-200 dark:border-gray-700">
		<button type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px {activeTab === 'sources' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-600 dark:text-slate-400'}"
			onclick={() => setTab("sources")}>
			Sources
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'staged'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("staged")}
		>
			Review queue
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'inference'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("inference")}
		>
			Live catalog
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'scoring'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => setTab("scoring")}
		>
			Scoring
		</button>
	</div>

	{#if activeTab === "sources"}
		<AdminProviders />
	{:else if activeTab === "scoring"}
		<AdminScoringPanel />
	{:else if activeTab === "staged"}
		<div class="flex items-start gap-2 sm:gap-4 lg:gap-6">
			<FilterPanel activeCount={stagedFilterCount} onClear={clearStagedFilters}>
				<label class="block text-sm">
					<span class="form-label">Review status</span>
					<select class="form-select" bind:value={stagedReview} onchange={updateReviewScope}>
						<option value="pending">Needs review</option>
						<option value="new">New models</option>
						<option value="update">Updates to live models</option>
						<option value="blocked">Blocked</option>
						<option value="all">All staged models</option>
					</select>
				</label>
				<label class="block text-sm">
					<span class="form-label">Catalog source</span>
					<select class="form-select" bind:value={stagedSourceId} onchange={updateReviewScope}>
						<option value="">All sources</option>
						<option value="unknown">Source connection unknown</option>
						{#if stagedSourceId && stagedSourceId !== "unknown" && !sources.some((source) => source.id === stagedSourceId)}
							<option value={stagedSourceId}>{stagedModels.find((row) => row.sourceName)?.sourceName ?? "Linked source"}</option>
						{/if}
						{#each sources as source (source.id)}
							<option value={source.id}>{source.name}</option>
						{/each}
					</select>
				</label>
				{#if stagedRunId}
					<a class="text-sm text-brand-600 hover:underline" href={`/app/admin/jobs?runId=${encodeURIComponent(stagedRunId)}`}>Sync run {shortJobId(stagedRunId)}</a>
					<button type="button" class="text-sm text-slate-600 hover:underline" onclick={() => { stagedRunId = ""; updateReviewScope(); }}>Clear run filter</button>
				{/if}
				{@render providerSelect(
					"staged-provider-filter",
					stagedProviderFilter,
					stagedProviderSelectOptions,
					setStagedProvider,
				)}
				<CapabilityFilterTiers
					selected={stagedCapabilityFilters}
					counts={stagedCapabilityCounts}
					compact
					onToggle={toggleStagedCapability}
				/>
				<label class="block text-sm">
					Fetched from
					<input
						type="date"
						bind:value={stagedFetchedFrom}
						onchange={() => (stagedOffset = 0)}
						class="form-input mt-1 block"
					/>
				</label>
				<label class="block text-sm">
					Fetched to
					<input
						type="date"
						bind:value={stagedFetchedTo}
						onchange={() => (stagedOffset = 0)}
						class="form-input mt-1 block"
					/>
				</label>
			</FilterPanel>
			<div class="min-w-0 flex-1 space-y-4">

	{#if !stagedLoading && Object.keys(stagedCapabilityCounts).length > 0}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Showing <span class="font-medium text-slate-900 dark:text-white">{stagedTotal}</span>
			staged model{stagedTotal === 1 ? "" : "s"}
			{#if stagedProviderFilter}
				from {stagedProviderFilterLabel}
			{/if}
			{#if hasActiveCapabilityFilters}
				with {stagedCapabilityFilters.join(" + ")}
			{/if}
		</p>
	{/if}

	<div class="flex flex-wrap gap-2 items-end">
			<div class="flex gap-2 min-w-0 flex-1">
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
			{#if !stagedLoading && stagedPromotableCount > 0}
				<button
					type="button"
					onclick={openBulkPromoteAll}
					class="shrink-0 px-4 py-2 rounded-md border border-brand-600 text-brand-700 dark:text-brand-300 text-sm font-medium hover:bg-brand-50 dark:hover:bg-brand-950/30"
				>
					Preview bulk promotion ({stagedPromotableCount})
				</button>
			{/if}
		</div>

		{#if stagedError}
			<p class="text-sm text-red-600 dark:text-red-400">{stagedError}</p>
		{:else if stagedLoading}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading staged models...</p>
		{:else if stagedModels.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{hasActiveStagedFilters || stagedSearch
					? "No staged models match your filters."
					: "No models need review. Sync a source to check for changes."}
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
									aria-label="Select all promotable models on this page"
									disabled={!stagedModels.some(canPromote)}
									class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
								/>
							</th>
							{#each STAGED_TABLE_HEADERS.slice(0, 2) as col}
								<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
									<button
										type="button"
										class="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 {stagedSortField === col.field ? 'text-brand-600 dark:text-brand-400' : ''}"
										aria-sort={stagedSortAria(col.field)}
										onclick={() => toggleStagedSort(col.field)}
									>
										{col.label}
										{#if stagedSortField === col.field}
											<span class="text-[10px] leading-none" aria-hidden="true">
												{stagedSortOrder === "asc" ? "▲" : "▼"}
											</span>
										{/if}
									</button>
								</th>
							{/each}
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase min-w-48">Capabilities</th>
							{#each STAGED_TABLE_HEADERS.slice(2) as col}
								<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
									<button
										type="button"
										class="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 {stagedSortField === col.field ? 'text-brand-600 dark:text-brand-400' : ''}"
										aria-sort={stagedSortAria(col.field)}
										onclick={() => toggleStagedSort(col.field)}
									>
										{col.label}
										{#if stagedSortField === col.field}
											<span class="text-[10px] leading-none" aria-hidden="true">
												{stagedSortOrder === "asc" ? "▲" : "▼"}
											</span>
										{/if}
									</button>
								</th>
							{/each}
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Review status</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Last run</th>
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
										disabled={!canPromote(row)}
										class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
									/>
								</td>
								<td class="px-4 py-3 text-sm text-slate-900 dark:text-white">
									<button
										type="button"
										onclick={() => openStagedDetail(row.id)}
										class="text-left hover:underline"
									>
										<div class="font-medium text-brand-600 dark:text-brand-400">{row.displayName}</div>
										<div class="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
									</button>
								</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.providerName}<div class="text-xs text-slate-500">{row.sourceName ?? "Source unknown"}</div></td>
								<td class="px-4 py-3 text-sm">
									<CapabilityBadges capabilities={row.capabilities} />
								</td>
								<td class="px-4 py-3 text-sm font-mono text-slate-700 dark:text-slate-300">{row.inferenceId}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.status}</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatDateTime(row.fetchedAt)}</td>
								<td class="px-4 py-3 text-sm">
									<span class="font-medium">{reviewLabels[row.reviewState]}</span>
									{#if row.reviewBlocker}
										<div class="text-xs text-slate-500">{row.reviewBlocker}</div>
									{/if}
								</td>
								<td class="px-4 py-3 text-sm whitespace-nowrap">
									{#if row.lastRefresh}
										<a
											href={`/app/admin/jobs?runId=${row.lastRefresh.jobId}`}
											class="font-mono text-xs text-brand-600 dark:text-brand-400 hover:underline"
											title={row.lastRefresh.jobId}
										>
											{shortJobId(row.lastRefresh.jobId)}
										</a>
										<div class="text-xs text-slate-500 dark:text-slate-400">
											{refreshOutcomeLabel(row.lastRefresh.outcome)} · {formatDateTime(row.lastRefresh.at)}
										</div>
									{:else}
										<span class="text-slate-400">—</span>
									{/if}
								</td>
								<td class="px-4 py-3 text-sm">
									{#if row.reviewState === "new" || row.reviewState === "update"}
										<button
											type="button"
											onclick={() => openPromote(row)}
											class="text-brand-600 dark:text-brand-400 hover:underline font-medium"
										>
											{row.reviewState === "update" ? "Review update" : "Review and promote"}
										</button>
									{/if}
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
			</div>
		</div>
	{:else}
		<div class="flex items-start gap-2 sm:gap-4 lg:gap-6">
			<FilterPanel activeCount={inferenceFilterCount} onClear={clearInferenceFilters}>
				{@render providerSelect(
					"inference-provider-filter",
					inferenceProviderFilter,
					inferenceProviderSelectOptions,
					setInferenceProvider,
				)}
				<CapabilityFilterTiers
					selected={inferenceCapabilityFilters}
					counts={inferenceCapabilityCounts}
					compact
					onToggle={toggleInferenceCapability}
				/>
			</FilterPanel>
			<div class="min-w-0 flex-1 space-y-4">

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

		{#if !providerGroupsLoading}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Showing <span class="font-medium text-slate-900 dark:text-white">{providerModelTotal}</span>
				inference model{providerModelTotal === 1 ? "" : "s"}
				{#if inferenceProviderFilter}
					from {inferenceProviderFilterLabel}
				{:else}
					across
					<span class="font-medium text-slate-900 dark:text-white">{providerGroups.length}</span>
					provider{providerGroups.length === 1 ? "" : "s"}
				{/if}
				{#if hasActiveInferenceCapabilityFilters}
					with {inferenceCapabilityFilters.join(" + ")}
				{/if}.
				Capability counts can add up to more than the provider total when a model has several capabilities.
			</p>
		{/if}

		{#if providerGroupsError}
			<p class="text-sm text-red-600 dark:text-red-400">{providerGroupsError}</p>
		{:else if providerGroupsLoading}
			<p class="text-sm text-slate-500 dark:text-slate-400">Loading inference models...</p>
		{:else if providerGroups.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{inferenceSearch || hasActiveInferenceFilters
					? "No inference models match your filters."
					: "No inference models found."}
			</p>
		{:else}
			<div class="space-y-3">
				{#each providerGroups as group (group.providerPrefix)}
					<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
						<div class="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
							<button
								type="button"
								class="text-left"
								aria-expanded={expandedProvider === group.providerPrefix}
								onclick={() => toggleInferenceProvider(group.providerPrefix)}
							>
								<span class="text-sm font-semibold text-slate-900 dark:text-white">{group.providerLabel}</span>
								<span class="ml-2 text-xs text-slate-500 dark:text-slate-400">{group.providerPrefix}</span>
							</button>
							<span class="inline-flex rounded-full bg-slate-100 dark:bg-gray-800 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-200">
								{group.count} model{group.count === 1 ? "" : "s"}
							</span>
						</div>
						{#if group.capabilities.length > 0}
							<div class="flex flex-wrap gap-1.5 px-4 pb-3">
								{#each group.capabilities as cap (cap.label)}
									<button
										type="button"
										class="rounded-full px-2 py-0.5 text-xs {expandedProvider === group.providerPrefix && providerCapability === cap.label
											? 'bg-brand-600 text-white'
											: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-gray-700'}"
										aria-pressed={expandedProvider === group.providerPrefix && providerCapability === cap.label}
										onclick={() => toggleProviderCapability(group.providerPrefix, cap.label)}
									>
										{cap.label}
										<span class="tabular-nums opacity-80">({cap.count})</span>
									</button>
								{/each}
							</div>
						{/if}
						{#if expandedProvider === group.providerPrefix}
							<div class="border-t border-slate-200 dark:border-gray-700 px-4 py-3 space-y-3">
								{#if inferenceError}
									<p class="text-sm text-red-600 dark:text-red-400">{inferenceError}</p>
								{:else if inferenceLoading}
									<p class="text-sm text-slate-500 dark:text-slate-400">Loading models...</p>
								{:else if inferenceModels.length === 0}
									<p class="text-sm text-slate-500 dark:text-slate-400">No models in this group.</p>
								{:else}
									<div class="overflow-x-auto">
										<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
											<thead>
												<tr>
													{#each INFERENCE_SORT_HEADERS as col (col.field)}
														<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
															<button
																type="button"
																class="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 {inferenceSortField === col.field ? 'text-brand-600 dark:text-brand-400' : ''}"
																aria-sort={inferenceSortAria(col.field)}
																onclick={() => toggleInferenceSort(col.field)}
															>
																{col.label}
																{#if inferenceSortField === col.field}
																	<span class="text-[10px]" aria-hidden="true">{inferenceSortOrder === "asc" ? "▲" : "▼"}</span>
																{/if}
															</button>
														</th>
													{/each}
													<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Capabilities</th>
													<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Inference ID</th>
													<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Context</th>
													<th class="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
												</tr>
											</thead>
											<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
												{#each inferenceModels as row (row.inferenceId)}
													<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50">
														<td class="px-3 py-2 text-sm">
															<button
																type="button"
																onclick={() => openInferenceDetail(row.inferenceId)}
																class="font-medium text-brand-600 dark:text-brand-400 hover:underline text-left"
															>
																{row.name}
															</button>
														</td>
														<td class="px-3 py-2 text-sm whitespace-nowrap text-slate-700 dark:text-slate-300">{formatDateTime(row.firstPromotedAt)}</td>
														<td class="px-3 py-2 text-sm whitespace-nowrap text-slate-700 dark:text-slate-300">{formatDateTime(row.updatedAt)}</td>
														<td class="px-3 py-2 text-sm"><CapabilityBadges capabilities={row.capabilities} /></td>
														<td class="px-3 py-2 text-sm font-mono text-slate-700 dark:text-slate-300">{row.inferenceId}</td>
														<td class="px-3 py-2 text-sm text-slate-700 dark:text-slate-300">{row.contextTokens.toLocaleString()}</td>
														<td class="px-3 py-2 text-sm text-slate-700 dark:text-slate-300">{row.status ?? "—"}</td>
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
							</div>
						{/if}
					</section>
				{/each}
			</div>
		{/if}
			</div>
		</div>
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

{#if demoteTarget}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 bg-black/50"
			aria-label="Close dialog"
			onclick={closeDemote}
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="demote-title"
			class="relative w-full max-w-lg rounded-lg bg-white dark:bg-gray-900 shadow-xl border border-slate-200 dark:border-gray-700 p-6"
		>
			<h2 id="demote-title" class="text-lg font-semibold text-slate-900 dark:text-white">
				Demote from inference
			</h2>
			<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
				{demoteTarget.displayName} (<span class="font-mono">{demoteTarget.inferenceId}</span>) will be removed from the inference catalog immediately. The staged model stays so it can be promoted again later.
			</p>
			{#if demoteError}
				<p class="mt-4 text-sm text-red-600 dark:text-red-400">{demoteError}</p>
			{/if}
			<div class="mt-6 flex justify-end gap-3">
				<button
					type="button"
					disabled={demoteSubmitting}
					onclick={closeDemote}
					class="px-4 py-2 rounded-md border border-slate-300 dark:border-gray-600 text-sm font-medium text-slate-700 dark:text-slate-300 disabled:opacity-50"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={demoteSubmitting}
					onclick={confirmDemote}
					class="px-4 py-2 rounded-md bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
				>
					{demoteSubmitting ? "Demoting..." : "Demote"}
				</button>
			</div>
		</div>
	</div>
{/if}

{#if bulkPromoteOpen}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 bg-black/50"
			aria-label="Close dialog"
			onclick={closeBulkPromote}
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="bulk-promote-title"
			class="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-lg bg-white dark:bg-gray-900 shadow-xl border border-slate-200 dark:border-gray-700 p-6"
		>
			<h2 id="bulk-promote-title" class="text-lg font-semibold text-slate-900 dark:text-white">
				Promote all matching staged models
			</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Applies to models matching your current search, provider, and capability filters.
			</p>

			{#if bulkPromoteLoading}
				<p class="mt-4 text-sm text-slate-500 dark:text-slate-400">Analyzing staged models...</p>
			{:else if bulkPromoteError}
				<p class="mt-4 text-sm text-red-600 dark:text-red-400">{bulkPromoteError}</p>
			{:else if bulkPromotePreview}
				<div class="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
					<p>
						<span class="font-medium text-slate-900 dark:text-white">{bulkPromotePreview.totalMatching}</span>
						matching staged model{bulkPromotePreview.totalMatching === 1 ? "" : "s"}
					</p>
					<ul class="list-disc list-inside space-y-1">
						<li>
							<span class="font-medium">{bulkPromotePreview.summary.create}</span> will be created
						</li>
						<li>
							<span class="font-medium">{bulkPromotePreview.summary.update}</span> will be updated
						</li>
						<li>
							<span class="font-medium">{bulkPromotePreview.summary.unchanged}</span> already match the inference catalog
						</li>
						{#if bulkPromotePreview.skipped.length > 0}
							<li class="text-amber-700 dark:text-amber-300">
								<span class="font-medium">{bulkPromotePreview.skipped.length}</span>
								invalid model{bulkPromotePreview.skipped.length === 1 ? "" : "s"} will be skipped
							</li>
						{/if}
					</ul>

					{#if bulkPromotePreview.candidates.length}
						<details class="rounded-md border border-slate-200 p-3 dark:border-gray-700">
							<summary class="cursor-pointer font-medium">Models to publish</summary>
							<ul class="mt-2 max-h-48 divide-y divide-slate-200 overflow-y-auto dark:divide-gray-700">
								{#each bulkPromotePreview.candidates as model (model.stagedModelId)}
									<li class="flex items-start justify-between gap-3 py-2">
										<div>
											<p>{model.displayName}</p>
											<p class="font-mono text-xs text-slate-500">{model.inferenceId}</p>
										</div>
										<span class="text-xs">{model.mode === "create" ? "New" : "Update"}</span>
									</li>
								{/each}
							</ul>
						</details>
					{/if}

					{#if bulkPromotePreview.skipped.length > 0}
						<button
							type="button"
							class="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline"
							onclick={() => (bulkPromoteShowSkipped = !bulkPromoteShowSkipped)}
						>
							{bulkPromoteShowSkipped ? "Hide" : "Show"} skipped models
						</button>
						{#if bulkPromoteShowSkipped}
							<div class="mt-2 max-h-48 overflow-y-auto rounded-md border border-slate-200 dark:border-gray-700">
								<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700 text-xs">
									<thead class="bg-slate-50 dark:bg-gray-800">
										<tr>
											<th class="px-3 py-2 text-left font-medium text-slate-500 dark:text-slate-400">Model</th>
											<th class="px-3 py-2 text-left font-medium text-slate-500 dark:text-slate-400">Reason</th>
										</tr>
									</thead>
									<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
										{#each bulkPromotePreview.skipped as row}
											<tr>
												<td class="px-3 py-2 text-slate-900 dark:text-white">{row.displayName}</td>
												<td class="px-3 py-2 text-slate-600 dark:text-slate-400">{row.message}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					{/if}
				</div>
			{/if}

			<div class="mt-6 flex justify-end gap-3">
				<button
					type="button"
					onclick={closeBulkPromote}
					class="px-4 py-2 rounded-md border border-slate-300 dark:border-gray-600 text-sm font-medium text-slate-700 dark:text-slate-300"
				>
					Cancel
				</button>
				{#if bulkPromotePreview && bulkPromoteActionableCount > 0}
					<button
						type="button"
						disabled={bulkPromoteSubmitting}
						onclick={confirmBulkPromote}
						class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
					>
						{#if bulkPromoteSubmitting}
							Promoting...
						{:else}
							Promote {bulkPromoteActionableCount} model{bulkPromoteActionableCount === 1 ? "" : "s"}
						{/if}
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

{#if detailOpen}
	<div class="fixed inset-0 z-50 flex">
		<button
			type="button"
			class="absolute inset-0 bg-black/40"
			aria-label="Close detail"
			onclick={closeDetail}
		></button>
		<aside class="relative ml-auto flex h-full w-full max-w-2xl flex-col bg-white dark:bg-gray-900 shadow-xl">
			<div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-700 px-4 py-3">
				<h2 class="text-sm font-semibold truncate text-slate-900 dark:text-white">{detailTitle}</h2>
				<button
					type="button"
					onclick={closeDetail}
					class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800"
				>
					Close
				</button>
			</div>
			<div class="flex-1 overflow-y-auto p-4">
				{#if detailLoading}
					<p class="text-sm text-slate-500">Loading detail…</p>
				{:else if detailData?.error}
					<p class="text-sm text-red-600 dark:text-red-400">{String(detailData.error)}</p>
				{:else if detailData}
					{#if detailData.kind === "inference" && typeof detailData.stagedModelId === "string"}
					<div class="mb-4 flex flex-wrap gap-3">
						<a class="text-sm text-brand-600 hover:underline" href={`/app/admin/registry?tab=staged&stagedModelId=${encodeURIComponent(detailData.stagedModelId)}`}>{detailData.hasPendingUpdate ? "Review update" : "View staged model"}</a>
						<button type="button" class="text-sm text-red-600 hover:underline" onclick={() => {
							if (detailData?.kind !== "inference") return;
							const { stagedModelId, name, inferenceId } = detailData;
							if (typeof stagedModelId !== "string" || typeof name !== "string" || typeof inferenceId !== "string") return;
							closeDetail();
							openDemote({ id: stagedModelId, displayName: name, inferenceId });
						}}>Demote</button>
					</div>
				{/if}
				{#if detailData.kind === "staged" && typeof detailData.id === "string"}
					<div class="mb-4 flex flex-wrap gap-3">
						{#if typeof detailData.importRunId === "string"}
							<a class="text-sm text-brand-600 hover:underline" href={`/app/admin/jobs?runId=${encodeURIComponent(detailData.importRunId)}`}>View import run</a>
						{/if}
						{#if detailData.reviewState === "new" || detailData.reviewState === "update"}
							<button type="button" class="text-sm font-medium text-brand-600 hover:underline" onclick={() => {
								const id = detailData?.id;
								const displayName = detailData?.displayName;
								const inferenceId = detailData?.inferenceId;
								if (typeof id !== "string" || typeof displayName !== "string" || typeof inferenceId !== "string") return;
								closeDetail();
								void openPromote({ id, displayName, inferenceId });
							}}>
								{detailData.reviewState === "update" ? "Review update" : "Review and promote"}
							</button>
						{:else if detailData.reviewBlocker}
							<p class="text-sm text-amber-700 dark:text-amber-400">{detailData.reviewBlocker}</p>
						{/if}
					</div>
				{/if}
				<AdminRegistryModelDetailPanel
						data={detailData}
						onOpenJson={openJsonModal}
						onComplianceSaved={() => {
							if (detailData?.kind === "staged" && detailData.id) {
								void openStagedDetail(detailData.id);
							}
						}}
					/>
				{/if}
			</div>
		</aside>
	</div>
{/if}

<JsonDetailModal
	open={jsonModalOpen}
	title={jsonModalTitle}
	data={jsonModalData}
	onClose={closeJsonModal}
/>
