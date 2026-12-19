<script lang="ts">
	import TaskTypePicker from "./TaskTypePicker.svelte";
	import FieldSchemaEditor from "./FieldSchemaEditor.svelte";
	import CriteriaEditor from "./CriteriaEditor.svelte";
	import {
		datasetTaskTypeLabel,
		normalizeCriteria,
		normalizeFieldSchema,
		suggestFieldSchema,
		taskTypeUsesCriteria,
		type DatasetField,
		type DatasetTaskType,
	} from "../../lib/dataset-task-types";

	interface TaskSettings {
		taskType?: DatasetTaskType;
		fieldSchema?: DatasetField[];
		criteria?: string[];
		hasImages?: boolean;
	}

	interface Props {
		orgId: string;
		dataset: { _id: string; projectId?: string } & TaskSettings;
		selectedVersion: number;
		canEdit: boolean;
		onsaved: (value: TaskSettings) => void;
	}

	let { orgId, dataset, selectedVersion, canEdit, onsaved }: Props = $props();

	// svelte-ignore state_referenced_locally
	let taskType = $state<DatasetTaskType | null>(dataset.taskType ?? null);
	// svelte-ignore state_referenced_locally
	let fields = $state<DatasetField[]>(dataset.fieldSchema ?? []);
	// svelte-ignore state_referenced_locally
	let criteria = $state<string[]>(dataset.criteria ?? []);
	// svelte-ignore state_referenced_locally
	let hasImages = $state(dataset.hasImages ?? false);
	let suggested = $state<DatasetField[]>([]);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let saved = $state(false);
	let editing = $state(false);

	const usesCriteria = $derived(taskTypeUsesCriteria(taskType));
	const dirty = $derived(
		taskType !== (dataset.taskType ?? null) ||
			JSON.stringify(fields) !== JSON.stringify(dataset.fieldSchema ?? []) ||
			JSON.stringify(criteria) !== JSON.stringify(dataset.criteria ?? []) ||
			hasImages !== (dataset.hasImages ?? false),
	);

	$effect(() => {
		if (taskType !== "field_extraction") return;
		const version = selectedVersion;
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/datasets/${dataset._id}/versions?version=${version}&skip=0&limit=50`)
			.then((res) => (res.ok ? res.json() : { samples: [] }))
			.then((data: { samples?: Array<{ expected?: unknown }> }) => {
				if (!cancelled) suggested = suggestFieldSchema(data.samples ?? []);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	});

	function cancel() {
		taskType = dataset.taskType ?? null;
		fields = dataset.fieldSchema ?? [];
		criteria = dataset.criteria ?? [];
		hasImages = dataset.hasImages ?? false;
		error = null;
		editing = false;
	}

	function changed() {
		saved = false;
	}

	async function save() {
		if (!taskType || saving) return;
		error = null;
		saved = false;
		const body: Record<string, unknown> = { taskType, hasImages };
		if (taskType === "field_extraction") {
			const parsed = normalizeFieldSchema(fields.filter((field) => field.name.trim()));
			if ("error" in parsed) {
				error = parsed.error;
				return;
			}
			body.fieldSchema = parsed.fields;
		}
		if (usesCriteria) {
			const parsed = normalizeCriteria(criteria);
			if ("error" in parsed) {
				error = parsed.error;
				return;
			}
			body.criteria = parsed.criteria;
		}
		saving = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as TaskSettings & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Couldn't save this.");
			fields = data.fieldSchema ?? [];
			criteria = data.criteria ?? [];
			hasImages = data.hasImages ?? false;
			saved = true;
			editing = false;
			onsaved({ taskType: data.taskType, fieldSchema: data.fieldSchema, criteria: data.criteria, hasImages: data.hasImages });
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't save this.";
		} finally {
			saving = false;
		}
	}
</script>

{#if editing}
<section class="card space-y-4 p-5" aria-label="What this dataset tests">
		<TaskTypePicker
			value={taskType}
			onchange={(value) => {
				taskType = value;
				changed();
			}}
			{hasImages}
			onimageschange={(value) => {
				hasImages = value;
				changed();
			}}
			hint="Sets the default metrics. Extraction datasets also need their fields; research and other tasks need what a good answer does."
		/>
		{#if taskType === "field_extraction"}
			<FieldSchemaEditor
				{fields}
				{suggested}
				onchange={(next) => {
					fields = next;
					changed();
				}}
			/>
		{/if}
		{#if usesCriteria}
			<CriteriaEditor
				{orgId}
				projectId={dataset.projectId}
				{taskType}
				{criteria}
				onchange={(next) => {
					criteria = next;
					changed();
				}}
			/>
		{/if}
		<div class="flex flex-wrap items-center gap-3">
			<button aria-busy={saving} type="button" class="btn btn--primary text-sm" disabled={!taskType || !dirty || saving} onclick={save}>
				{saving ? "Saving…" : "Save"}
			</button>
			<button type="button" class="btn btn--ghost text-sm" disabled={saving} onclick={cancel}>Cancel</button>
			{#if error}<span role="alert" class="text-sm text-danger">{error}</span>{/if}
		</div>
</section>
{:else}
<section class="{dataset.taskType ? 'panel panel--muted' : 'notice notice--info p-4'} text-sm" aria-label="What this dataset tests">
	<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
		{#if dataset.taskType}
			<p class="text-ink">
				<span class="text-ink-muted">Tests:</span>
				<span class="font-medium">{datasetTaskTypeLabel(dataset.taskType)}</span>{dataset.hasImages ? " · records include images" : ""}
			</p>
		{:else}
			<p>Nobody has said what this dataset tests yet. Benchmarks use that to pick the right scores.</p>
		{/if}
		{#if canEdit}<button type="button" class="link" onclick={() => ((editing = true), (saved = false))}>{dataset.taskType ? "Change" : "Choose"}</button>{/if}
		{#if saved}<span role="status" class="text-emerald-700 dark:text-emerald-300">Saved</span>{/if}
	</div>
	{#if dataset.fieldSchema?.length}
		<p class="mt-1 text-ink-muted">Fields: {dataset.fieldSchema.map((field) => `${field.name} (${field.type})`).join(", ")}</p>
	{/if}
	{#if dataset.criteria?.length}
		<details class="mt-1 text-ink-muted">
			<summary class="cursor-pointer">What a good answer does ({dataset.criteria.length})</summary>
			<ol class="mt-1 list-decimal space-y-1 pl-5">
				{#each dataset.criteria as criterion, index (index)}<li>{criterion}</li>{/each}
			</ol>
		</details>
	{/if}
</section>
{/if}
