<script lang="ts">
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
		fetchedAt: string;
	}

	interface InferenceRow {
		id: string;
		inferenceId: string;
		name: string;
		status?: string;
		contextTokens: number;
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

	let activeTab = $state<"staged" | "inference">("staged");

	let stagedModels = $state<StagedRow[]>([]);
	let stagedTotal = $state(0);
	let stagedOffset = $state(0);
	let stagedSearch = $state("");
	let stagedSearchInput = $state("");
	let stagedLoading = $state(true);
	let stagedError = $state<string | null>(null);

	let inferenceModels = $state<InferenceRow[]>([]);
	let inferenceTotal = $state(0);
	let inferenceOffset = $state(0);
	let inferenceSearch = $state("");
	let inferenceSearchInput = $state("");
	let inferenceLoading = $state(true);
	let inferenceError = $state<string | null>(null);

	let promoteOpen = $state(false);
	let promotePreview = $state<PromotePreview | null>(null);
	let promoteTarget = $state<StagedRow | null>(null);
	let promoteLoading = $state(false);
	let promoteSubmitting = $state(false);
	let promoteError = $state<string | null>(null);
	let promoteSuccess = $state<string | null>(null);

	let stagedPage = $derived(Math.floor(stagedOffset / LIMIT) + 1);
	let stagedTotalPages = $derived(Math.max(1, Math.ceil(stagedTotal / LIMIT)));
	let inferencePage = $derived(Math.floor(inferenceOffset / LIMIT) + 1);
	let inferenceTotalPages = $derived(Math.max(1, Math.ceil(inferenceTotal / LIMIT)));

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

	async function fetchStaged() {
		stagedLoading = true;
		stagedError = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(stagedOffset),
			});
			if (stagedSearch.trim()) params.set("search", stagedSearch.trim());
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
			};
			stagedModels = data.models;
			stagedTotal = data.total;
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
			inferenceModels = data.models;
			inferenceTotal = data.total;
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

	async function openPromote(row: StagedRow) {
		promoteTarget = row;
		promotePreview = null;
		promoteError = null;
		promoteSuccess = null;
		promoteOpen = true;
		promoteLoading = true;
		try {
			const res = await fetch(
				`/api/admin/registry/staged-models/${row.id}/promote-preview`,
				{ credentials: "include" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { preview: PromotePreview };
			promotePreview = data.preview;
		} catch (err) {
			promoteError = err instanceof Error ? err.message : "Failed to load promote preview";
		} finally {
			promoteLoading = false;
		}
	}

	function closePromote() {
		promoteOpen = false;
		promoteTarget = null;
		promotePreview = null;
		promoteError = null;
	}

	async function confirmPromote() {
		if (!promoteTarget) return;
		promoteSubmitting = true;
		promoteError = null;
		try {
			const res = await fetch(
				`/api/admin/registry/staged-models/${promoteTarget.id}/promote`,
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
			const data = (await res.json()) as {
				result: { mode: string; inferenceId: string };
			};
			promoteSuccess = `Promoted to inference catalog (${data.result.mode}: ${data.result.inferenceId}).`;
			closePromote();
			await Promise.all([fetchStaged(), fetchInference()]);
		} catch (err) {
			promoteError = err instanceof Error ? err.message : "Failed to promote model";
		} finally {
			promoteSubmitting = false;
		}
	}

	$effect(() => {
		const _ = stagedOffset;
		const __ = stagedSearch;
		if (activeTab === "staged") fetchStaged();
	});

	$effect(() => {
		const _ = inferenceOffset;
		const __ = inferenceSearch;
		if (activeTab === "inference") fetchInference();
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
			onclick={() => (activeTab = "staged")}
		>
			Staged models
		</button>
		<button
			type="button"
			class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {activeTab === 'inference'
				? 'border-brand-600 text-brand-600 dark:text-brand-400'
				: 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
			onclick={() => (activeTab = "inference")}
		>
			Inference models
		</button>
	</div>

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
			<p class="text-sm text-slate-500 dark:text-slate-400">No staged models found.</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
					<thead class="bg-slate-50 dark:bg-gray-800">
						<tr>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Model</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Provider</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Inference ID</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Fetched</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">In catalog</th>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Actions</th>
						</tr>
					</thead>
					<tbody class="bg-white dark:bg-gray-900 divide-y divide-slate-200 dark:divide-gray-700">
						{#each stagedModels as row}
							<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50">
								<td class="px-4 py-3 text-sm text-slate-900 dark:text-white">
									<div class="font-medium">{row.displayName}</div>
									<div class="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
								</td>
								<td class="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">{row.providerName}</td>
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
			<p class="text-sm text-slate-500 dark:text-slate-400">No inference models found.</p>
		{:else}
			<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
				<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
					<thead class="bg-slate-50 dark:bg-gray-800">
						<tr>
							<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Name</th>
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
				Promote staged model
			</h2>
			{#if promoteTarget}
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
					{promoteTarget.displayName} → <span class="font-mono">{promoteTarget.inferenceId}</span>
				</p>
			{/if}

			{#if promoteLoading}
				<p class="mt-4 text-sm text-slate-500 dark:text-slate-400">Loading preview...</p>
			{:else if promoteError}
				<p class="mt-4 text-sm text-red-600 dark:text-red-400">{promoteError}</p>
			{:else if promotePreview}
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
			{/if}

			<div class="mt-6 flex justify-end gap-3">
				<button
					type="button"
					onclick={closePromote}
					class="px-4 py-2 rounded-md border border-slate-300 dark:border-gray-600 text-sm font-medium text-slate-700 dark:text-slate-300"
				>
					Cancel
				</button>
				{#if promotePreview && promotePreview.mode !== "unchanged"}
					<button
						type="button"
						disabled={promoteSubmitting}
						onclick={confirmPromote}
						class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
					>
						{promoteSubmitting ? "Promoting..." : promotePreview.mode === "create" ? "Create inference model" : "Update inference model"}
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
