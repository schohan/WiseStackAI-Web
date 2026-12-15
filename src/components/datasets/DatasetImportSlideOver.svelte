<script lang="ts">
	import DatasetUploader from "./DatasetUploader.svelte";
	import PromptCaseBuilder from "./intake/PromptCaseBuilder.svelte";
	import SampleDatasetGallery from "./SampleDatasetGallery.svelte";
	import type { DatasetAddIntent, DatasetDisplay } from "./dataset-display";
	import type { IntakeMode, PromptCaseSource } from "./intake/types";

	interface Props {
		orgId: string;
		/** Opens the build-from-prompt panel instead of the upload or generate forms. */
		promptSource?: PromptCaseSource;
		/** New datasets land in this project. */
		projectId: string;
		scenarioId?: string;
		resumeSynthesisJobId?: string;
		intent: DatasetAddIntent;
		onimported: (dataset: DatasetDisplay) => void | Promise<void>;
		onclose: () => void;
	}

	let {
		orgId,
		promptSource,
		projectId,
		scenarioId,
		resumeSynthesisJobId,
		intent,
		onimported,
		onclose,
	}: Props = $props();

	const panelCopy = {
		upload: { title: "Upload a file", subtitle: "CSV, JSON, or JSONL with an input and an expected output on each row." },
		generate: { title: "Generate a dataset", subtitle: "Generate records from documents or pasted context, then review them." },
		templates: { title: "Start from a template", subtitle: "Import a ready-made dataset." },
	};
	const panelTitle = $derived(resumeSynthesisJobId ? "Dataset generation" : promptSource ? "Create cases from your prompt" : panelCopy[intent].title);
	const panelSubtitle = $derived(promptSource
		? "Your prompt is case 1, and a few more are drafted for you. Check the expected answers, then save."
		: panelCopy[intent].subtitle);

	const uploaderMode = $derived<IntakeMode>(
		intent === "generate" ? "documents" : "import",
	);

	const uploaderModes = $derived<IntakeMode[]>(
		intent === "generate"
			? ["documents", "contexts"]
			: ["import"],
	);

	function handleBackdropKey(e: KeyboardEvent) {
		if (e.key === "Escape") onclose();
	}

	let savedDatasetId = $state("");
	let saveLookupError = $state(false);

	async function handleImported(dataset: DatasetDisplay) {
		await onimported(dataset);
		onclose();
	}

	async function handleUploaded(datasetId?: string) {
		if (!datasetId) {
			onclose();
			return;
		}
		savedDatasetId = datasetId;
		saveLookupError = false;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}`);
			if (!res.ok) throw new Error("Could not open saved dataset");
			const { dataset } = await res.json() as { dataset: DatasetDisplay };
			await handleImported(dataset);
		} catch {
			saveLookupError = true;
		}
	}
</script>

<div class="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={panelTitle}>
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
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">{panelTitle}</h2>
				{#if !resumeSynthesisJobId}
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{panelSubtitle}</p>
				{/if}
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

		<div class="flex-1 overflow-y-auto px-5 py-4">
			{#if savedDatasetId}
				<p class="text-sm" role="status">
					{saveLookupError ? "Dataset saved. Could not open it." : "Opening saved dataset…"}
					{#if saveLookupError}
						<button type="button" class="text-primary underline" onclick={() => handleUploaded(savedDatasetId)}>Retry</button>
					{/if}
				</p>
			{:else if promptSource}
				<PromptCaseBuilder
					{orgId}
					{projectId}
					prompt={promptSource.prompt}
					context={promptSource.context}
					defaultName={promptSource.datasetName}
					defaultTaskType={promptSource.taskType}
					onsave={handleUploaded}
					oncancel={onclose}
				/>
			{:else if intent === "templates"}
				<SampleDatasetGallery
					{orgId}
					{projectId}
					canCreate
					scenarioIdFilter={scenarioId}
					variant="accordion"
					onimported={handleImported}
				/>
			{:else}
				<DatasetUploader
					{orgId}
					{projectId}
					{resumeSynthesisJobId}
					initialMode={uploaderMode}
					enabledModes={uploaderModes}
					showPageHeader={false}
					embedded
					onsave={handleUploaded}
					oncancel={onclose}
				/>
			{/if}
		</div>
	</div>
</div>
