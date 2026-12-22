<script lang="ts">
	import { onMount } from "svelte";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import {
		isSaveCaseTaskType,
		saveCaseTarget,
		type SaveCaseDatasetOption,
		type SaveCaseTaskType,
	} from "../../lib/features/quick-compare/workflows/quick-compare/save-as-case-target";

	/** The form that saves a comparison as a dataset case. It sits in a dialog and starts fresh each time. */
	interface Props {
		orgId: string;
		/** The comparison's project; cases are saved to its datasets. */
		projectId: string;
		matchId: string;
		/** Prefills the expected answer, usually the preferred model's output. */
		suggestedAnswer: string;
		hasAttachment: boolean;
		onclose: () => void;
	}

	let { orgId, projectId, matchId, suggestedAnswer, hasAttachment, onclose }: Props = $props();

	type TaskType = SaveCaseTaskType;
	type DatasetOption = SaveCaseDatasetOption;

	let taskType = $state<TaskType>("question_answering");
	let answer = $state("");
	let datasets = $state<DatasetOption[]>([]);
	let linkedDataset = $state<DatasetOption | null>(null);
	let target = $state<string>("new");
	let newName = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);
	let saved = $state<{ datasetId: string; name: string } | null>(null);
	let userPickedTask = false;
	let loadPromise: Promise<void> | null = null;

	const matching = $derived(datasets.filter((dataset) => dataset.taskType === taskType));

	function applyLoaded(next: DatasetOption[], linked: DatasetOption | null) {
		datasets = linked?._id && !next.some((dataset) => dataset._id === linked._id) ? [linked, ...next] : next;
		linkedDataset = linked;
		if (userPickedTask) {
			const kept = datasets.find((dataset) => dataset._id === target && dataset.taskType === taskType);
			target = kept?._id ?? datasets.find((dataset) => dataset.taskType === taskType)?._id ?? "new";
			return;
		}
		const choice = saveCaseTarget(datasets, taskType, linked?._id ?? null);
		taskType = choice.taskType;
		target = choice.target;
	}

	function loadDatasets() {
		loadPromise ??= (async () => {
			try {
				const params = new URLSearchParams({ projectId, quickCompareId: matchId });
				const res = await fetch(`/api/orgs/${orgId}/datasets?${params}`);
				const data = (await res.json().catch(() => ({}))) as {
					datasets?: DatasetOption[];
					linkedDataset?: DatasetOption | null;
				};
				const rows = Array.isArray(data) ? data : (data.datasets ?? []);
				const linked = !Array.isArray(data) && data.linkedDataset?._id ? data.linkedDataset : null;
				applyLoaded(rows, linked);
			} catch {
				datasets = [];
			}
		})();
		return loadPromise;
	}

	onMount(() => {
		answer = suggestedAnswer;
		void loadDatasets();
	});

	function chooseTask(next: TaskType) {
		userPickedTask = true;
		taskType = next;
		const kept = datasets.find((dataset) => dataset._id === target && dataset.taskType === next);
		target = kept?._id ?? datasets.find((dataset) => dataset.taskType === next)?._id ?? "new";
	}

	function selectDataset(dataset: DatasetOption) {
		if (isSaveCaseTaskType(dataset.taskType)) taskType = dataset.taskType;
		target = dataset._id;
		if (!datasets.some((row) => row._id === dataset._id)) datasets = [dataset, ...datasets];
	}

	async function save() {
		error = null;
		saving = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/quick-compare/${matchId}/save-case`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					taskType,
					reference: answer,
					...(target === "new" ? { newDatasetName: newName } : { datasetId: target }),
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				datasetId?: string;
				name?: string;
				error?: string;
				taskType?: string;
				code?: string;
			};
			if (res.status === 409 || data.code === "DATASET_NAME_CONFLICT") {
				if (data.datasetId) {
					selectDataset({ _id: data.datasetId, name: data.name ?? "dataset", taskType: data.taskType });
				}
				const label = data.name?.trim();
				error = label
					? `A dataset named "${label}" already exists. Choose that dataset, or use a different name.`
					: (data.error && data.error !== "Internal server error"
						? data.error
						: "A dataset with that name already exists. Choose that dataset, or use a different name.");
				return;
			}
			if (!res.ok || !data.datasetId) throw new Error(data.error ?? "Could not save the test case");
			saved = { datasetId: data.datasetId, name: data.name ?? "dataset" };
			linkedDataset = { _id: data.datasetId, name: data.name ?? "dataset", taskType };
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the test case";
		} finally {
			saving = false;
		}
	}
</script>

{#if saved}
	<h2 id="save-case-title" class="section-title">Save as test case</h2>
	<p role="status" class="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
		Saved to <a class="link" href={FIND_ROUTES.projectDatasets(projectId, { dataset: saved.datasetId })}>{saved.name}</a>.
	</p>
	<div class="mt-4 flex justify-end"><button type="button" class="btn" onclick={onclose}>Close</button></div>
{:else}
	<div class="space-y-4">
		<div>
			<h2 id="save-case-title" class="section-title">Save as test case</h2>
			<p class="mt-1 text-sm text-ink-muted">
				{#if linkedDataset}
					Already saved to <a class="link" href={FIND_ROUTES.projectDatasets(projectId, { dataset: linkedDataset._id })}>{linkedDataset.name}</a>. Saving again adds or updates a case.
				{:else}
					{hasAttachment ? "Save the image, prompt, and expected answer to a dataset." : "Save the prompt and expected answer to a dataset."}
				{/if}
			</p>
		</div>
		<fieldset>
			<legend class="form-label">What does this case test?</legend>
			<div class="mt-1 flex flex-wrap gap-4 text-sm">
				<label class="flex items-center gap-2">
					<input type="radio" name="save-case-task" value="question_answering" checked={taskType === "question_answering"} onchange={() => chooseTask("question_answering")} />
					Answer a question
				</label>
				<label class="flex items-center gap-2">
					<input type="radio" name="save-case-task" value="field_extraction" checked={taskType === "field_extraction"} onchange={() => chooseTask("field_extraction")} />
					Extract fields
				</label>
			</div>
		</fieldset>
		<div>
			<label class="form-label" for="save-case-answer">Expected answer</label>
			<p class="text-xs text-ink-subtle">
				{taskType === "field_extraction" ? "A JSON object of fields, e.g. {\"total\": \"$12.50\"}. Correct it before saving." : "Starts from the chosen model's output. Correct it before saving."}
			</p>
			<textarea id="save-case-answer" class="form-input mt-1 w-full font-mono text-sm" rows="4" bind:value={answer}></textarea>
		</div>
		<div class="grid gap-3 sm:grid-cols-2">
			<div>
				<label class="form-label" for="save-case-target">Dataset</label>
				<select id="save-case-target" class="form-input mt-1 w-full" bind:value={target}>
					{#each matching as dataset (dataset._id)}
						<option value={dataset._id}>{dataset.name}</option>
					{/each}
					<option value="new">New dataset…</option>
				</select>
			</div>
			{#if target === "new"}
				<div>
					<label class="form-label" for="save-case-name">New dataset name</label>
					<input id="save-case-name" class="form-input mt-1 w-full" maxlength="100" bind:value={newName} placeholder="e.g. Receipt questions" />
				</div>
			{/if}
		</div>
		{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
		<div class="flex justify-end gap-2">
			<button aria-busy={saving} type="button" class="btn btn--primary" disabled={saving || !answer.trim() || (target === "new" && !newName.trim())} onclick={save}>
				{saving ? "Saving…" : "Save case"}
			</button>
			<button type="button" class="btn btn--ghost" onclick={onclose}>Cancel</button>
		</div>
	</div>
{/if}
