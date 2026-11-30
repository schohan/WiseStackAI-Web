<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find/routes";

	interface Props {
		orgId: string;
		teamId?: string | null;
		matchId: string;
		/** Prefills the expected answer, usually the preferred model's output. */
		suggestedAnswer: string;
		hasAttachment: boolean;
	}

	let { orgId, teamId = null, matchId, suggestedAnswer, hasAttachment }: Props = $props();

	type TaskType = "image_qa" | "field_extraction";
	interface DatasetOption {
		_id: string;
		name: string;
		taskType?: string;
	}

	let open = $state(false);
	let taskType = $state<TaskType>("image_qa");
	// svelte-ignore state_referenced_locally
	let answer = $state(suggestedAnswer);
	let datasets = $state<DatasetOption[]>([]);
	let target = $state<string>("new");
	let newName = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);
	let saved = $state<{ datasetId: string; name: string } | null>(null);

	const matching = $derived(datasets.filter((dataset) => dataset.taskType === taskType));

	async function start() {
		open = true;
		saved = null;
		error = null;
		answer = answer || suggestedAnswer;
		try {
			const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
			const res = await fetch(`/api/orgs/${orgId}/datasets${query}`);
			const data = (await res.json().catch(() => ({}))) as { datasets?: DatasetOption[] } | DatasetOption[];
			datasets = Array.isArray(data) ? data : (data.datasets ?? []);
		} catch {
			datasets = [];
		}
	}

	$effect(() => {
		// Default to the first dataset of the chosen kind; otherwise create one.
		target = matching[0]?._id ?? "new";
	});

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
			const data = (await res.json().catch(() => ({}))) as { datasetId?: string; name?: string; error?: string };
			if (!res.ok || !data.datasetId) throw new Error(data.error ?? "Could not save the test case");
			saved = { datasetId: data.datasetId, name: data.name ?? "dataset" };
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
			{hasAttachment ? "Keep this image, prompt and the right answer as a case to benchmark later." : "Keep this prompt and the right answer as a case to benchmark later."}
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
					<input type="radio" name="save-case-task" value="image_qa" checked={taskType === "image_qa"} onchange={() => (taskType = "image_qa")} />
					Ask about an image
				</label>
				<label class="flex items-center gap-2">
					<input type="radio" name="save-case-task" value="field_extraction" checked={taskType === "field_extraction"} onchange={() => (taskType = "field_extraction")} />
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
