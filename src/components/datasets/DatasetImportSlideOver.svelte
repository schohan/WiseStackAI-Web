<script lang="ts">
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import DatasetIntakeShell from "./intake/DatasetIntakeShell.svelte";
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
		/** The button on a template the project already has. */
		existingLabel?: string;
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
		existingLabel = "Open",
		onimported,
		onclose,
	}: Props = $props();

	const panelCopy = {
		upload: { title: "Upload a file", subtitle: "Questions with the answers you expect, in a CSV, JSON or JSONL file." },
		generate: { title: "Generate a dataset", subtitle: "A model writes questions and answers from your documents or text. You check them before saving." },
		templates: { title: "Start from a template", subtitle: "Ready-made records to try benchmarks with." },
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

	/** Set by the form while closing would lose something the person did. */
	let unsaved = $state(false);
	let askDiscard = $state(false);

	function requestClose() {
		if (unsaved && !savedDatasetId) askDiscard = true;
		else onclose();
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

<GuideSlideOver open wide title={panelTitle} subtitle={resumeSynthesisJobId ? undefined : panelSubtitle} onclose={requestClose}>
	{#if savedDatasetId}
		<p class="text-sm" role="status">
			{saveLookupError ? "Dataset saved. Could not open it." : "Opening saved dataset…"}
			{#if saveLookupError}
				<button type="button" class="link" onclick={() => handleUploaded(savedDatasetId)}>Retry</button>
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
			oncancel={requestClose}
			bind:unsaved
		/>
	{:else if intent === "templates"}
		<SampleDatasetGallery
			{orgId}
			{projectId}
			canCreate
			scenarioIdFilter={scenarioId}
			{existingLabel}
			onimported={handleImported}
		/>
	{:else}
		<DatasetIntakeShell
			{orgId}
			{projectId}
			{resumeSynthesisJobId}
			initialMode={uploaderMode}
			enabledModes={uploaderModes}
			embedded
			onsave={handleUploaded}
			oncancel={requestClose}
			bind:unsaved
		/>
	{/if}
</GuideSlideOver>

<ConfirmDialog bind:open={askDiscard} title="Close without saving?" confirmLabel="Discard" tone="danger" onconfirm={onclose}>
	What you added here hasn't been saved and will be lost.
</ConfirmDialog>
