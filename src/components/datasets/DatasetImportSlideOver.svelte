<script lang="ts">
	import DatasetUploader from "./DatasetUploader.svelte";
	import SampleDatasetGallery from "./SampleDatasetGallery.svelte";

	interface Team {
		_id: string;
		name: string;
	}

	interface ImportedDataset {
		_id: string;
		name: string;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
		teamId: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		canCreate?: boolean;
		importTeamId?: string;
		presetId?: string;
		evaluationId?: string;
		allowEvaluationScope?: boolean;
		initialTab?: "upload" | "samples" | "generate";
		onimported: (dataset: ImportedDataset) => void;
		onclose: () => void;
	}

	let {
		orgId,
		teams,
		canCreate = false,
		importTeamId = "",
		presetId,
		evaluationId,
		allowEvaluationScope = false,
		initialTab = "upload",
		onimported,
		onclose,
	}: Props = $props();

	let panelTab = $state<"upload" | "samples" | "generate">(
		initialTab === "generate" ? "generate" : initialTab,
	);

	function handleBackdropKey(e: KeyboardEvent) {
		if (e.key === "Escape") onclose();
	}

	async function handleUploaded(datasetId?: string) {
		if (!datasetId) {
			onclose();
			return;
		}
		const res = await fetch(
			`/api/orgs/${orgId}/datasets?teamId=${encodeURIComponent(importTeamId || teams[0]?._id || "")}`,
		);
		if (res.ok) {
			const data = (await res.json()) as { datasets: ImportedDataset[] };
			const match = data.datasets.find((d) => d._id === datasetId);
			if (match) {
				onimported(match);
				onclose();
				return;
			}
		}
		onclose();
	}
</script>

<div class="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Import dataset">
	<div
		class="absolute inset-0 bg-black/40 backdrop-blur-sm"
		role="button"
		tabindex="-1"
		onclick={onclose}
		onkeydown={handleBackdropKey}
	></div>

	<div class="relative w-full max-w-2xl bg-white dark:bg-gray-900 shadow-elevated flex flex-col max-h-full">
		<div
			class="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800 px-5 py-4 flex items-center justify-between gap-3"
		>
			<div class="min-w-0">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Add golden dataset</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Import, upload, or generate goldens — without leaving the evaluation.
				</p>
			</div>
			<button
				type="button"
				class="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-md"
				onclick={onclose}
				aria-label="Close"
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<div class="flex border-b border-slate-200 dark:border-gray-800 px-5 gap-4 overflow-x-auto">
			{#each [
				{ id: "upload" as const, label: "Upload / import" },
				{ id: "generate" as const, label: "Generate" },
				{ id: "samples" as const, label: "Samples" },
			] as tab (tab.id)}
				<button
					type="button"
					class="py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap {panelTab === tab.id
						? 'border-primary text-primary'
						: 'border-transparent text-slate-500'}"
					onclick={() => (panelTab = tab.id)}
				>
					{tab.label}
				</button>
			{/each}
		</div>

		<div class="flex-1 overflow-y-auto px-5 py-4">
			{#if panelTab === "upload" || panelTab === "generate"}
				{#if canCreate}
					<DatasetUploader
						{orgId}
						{teams}
						defaultTeamId={importTeamId}
						{presetId}
						{evaluationId}
						allowEvaluationScope={allowEvaluationScope || !!evaluationId}
						embedded
						onsave={handleUploaded}
						oncancel={onclose}
					/>
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400">
						You do not have permission to create datasets. Ask an admin or use sample datasets.
					</p>
				{/if}
			{:else}
				<SampleDatasetGallery
					{orgId}
					{teams}
					{canCreate}
					importTeamId={importTeamId}
					onimported={(dataset) => {
						onimported(dataset as ImportedDataset);
						onclose();
					}}
				/>
			{/if}
		</div>
	</div>
</div>
