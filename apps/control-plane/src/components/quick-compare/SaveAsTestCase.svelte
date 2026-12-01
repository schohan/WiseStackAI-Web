<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find/routes";
	import {
		isSaveCaseTaskType,
		saveCaseTarget,
		type SaveCaseDatasetOption,
		type SaveCaseTaskType,
	} from "../../lib/features/quick-compare/workflows/quick-compare/save-as-case-target";

	interface Props {
		orgId: string;
		teamId?: string | null;
		matchId: string;
		/** Prefills the expected answer, usually the preferred model's output. */
		suggestedAnswer: string;
		hasAttachment: boolean;
	}

	let { orgId, teamId = null, matchId, suggestedAnswer, hasAttachment }: Props = $props();

	type TaskType = SaveCaseTaskType;
	type DatasetOption = SaveCaseDatasetOption;

	let open = $state(false);
	let taskType = $state<TaskType>("image_qa");
	// svelte-ignore state_referenced_locally
	let answer = $state(suggestedAnswer);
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
				const params = new URLSearchParams({ quickCompareId: matchId });
				if (teamId) params.set("teamId", teamId);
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

	$effect(() => {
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

	async function start() {
		open = true;
		saved = null;
		error = null;
		answer = answer || suggestedAnswer;
		await loadDatasets();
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

{#if !open}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
		<button type="button" class="btn btn--secondary" onclick={start}>Save as test case</button>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{#if linkedDataset}
				Already saved to <a class="link" href="{FIND_ROUTES.datasets}?dataset={linkedDataset._id}">{linkedDataset.name}</a>.
				Save this run to add its answer as another case.
			{:else}
				{hasAttachment ? "Keep this image, prompt and the right answer as a case to benchmark later." : "Keep this prompt and the right answer as a case to benchmark later."}
			{/if}
		</p>
	</div>
{:else if saved}
	<p role="status" class="text-sm text-emerald-700 dark:text-emerald-300">
		Saved to <a class="link" href="{FIND_ROUTES.datasets}?dataset={saved.datasetId}">{saved.name}</a>.
	</p>
{:else}
	<section class="card space-y-4 p-4" aria-labelledby="save-case-title">
		<h3 id="save-case-title" class="font-semibold text-slate-900 dark:text-white">Save as test case</h3>
		<fieldset>
			<legend class="form-label">What does this case test?</legend>
			<div class="mt-1 flex flex-wrap gap-4 text-sm">
				<label class="flex items-center gap-2">
					<input type="radio" name="save-case-task" value="image_qa" checked={taskType === "image_qa"} onchange={() => chooseTask("image_qa")} />
					Ask about an image
				</label>
				<label class="flex items-center gap-2">
					<input type="radio" name="save-case-task" value="field_extraction" checked={taskType === "field_extraction"} onchange={() => chooseTask("field_extraction")} />
					Extract fields
				</label>
			</div>
		</fieldset>
		<div>
			<label class="form-label" for="save-case-answer">Expected answer</label>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				{taskType === "field_extraction" ? "A JSON object of fields, e.g. {\"total\": \"$12.50\"}. Correct it before saving." : "Starts from the preferred output. Correct it before saving."}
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
		<div class="flex gap-2">
			<button type="button" class="btn btn--primary" disabled={saving || !answer.trim() || (target === "new" && !newName.trim())} onclick={save}>
				{saving ? "Saving…" : "Save case"}
			</button>
			<button type="button" class="btn btn--ghost" onclick={() => (open = false)}>Cancel</button>
		</div>
	</section>
{/if}
