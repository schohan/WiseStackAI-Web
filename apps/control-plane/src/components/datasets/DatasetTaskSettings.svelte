<script lang="ts">
	import TaskTypePicker from "./TaskTypePicker.svelte";
	import FieldSchemaEditor from "./FieldSchemaEditor.svelte";
	import {
		datasetTaskTypeLabel,
		normalizeFieldSchema,
		suggestFieldSchema,
		type DatasetField,
		type DatasetTaskType,
	} from "../../lib/dataset-task-types";

	interface Props {
		orgId: string;
		dataset: { _id: string; taskType?: DatasetTaskType; fieldSchema?: DatasetField[] };
		selectedVersion: number;
		canEdit: boolean;
		onsaved?: (value: { taskType?: DatasetTaskType; fieldSchema?: DatasetField[] }) => void;
	}

	let { orgId, dataset, selectedVersion, canEdit, onsaved }: Props = $props();

	// svelte-ignore state_referenced_locally
	let taskType = $state<DatasetTaskType | null>(dataset.taskType ?? null);
	// svelte-ignore state_referenced_locally
	let fields = $state<DatasetField[]>(dataset.fieldSchema ?? []);
	let suggested = $state<DatasetField[]>([]);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let saved = $state(false);

	const dirty = $derived(
		taskType !== (dataset.taskType ?? null) || JSON.stringify(fields) !== JSON.stringify(dataset.fieldSchema ?? []),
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

	async function save() {
		if (!taskType || saving) return;
		error = null;
		saved = false;
		const body: Record<string, unknown> = { taskType };
		if (taskType === "field_extraction") {
			const parsed = normalizeFieldSchema(fields.filter((field) => field.name.trim()));
			if ("error" in parsed) {
				error = parsed.error;
				return;
			}
			body.fieldSchema = parsed.fields;
		}
		saving = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				taskType?: DatasetTaskType;
				fieldSchema?: DatasetField[];
			};
			if (!res.ok) throw new Error(data.error ?? "Could not save");
			dataset.taskType = data.taskType;
			dataset.fieldSchema = data.fieldSchema;
			fields = data.fieldSchema ?? [];
			saved = true;
			onsaved?.({ taskType: data.taskType, fieldSchema: data.fieldSchema });
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save";
		} finally {
			saving = false;
		}
	}
</script>

<section class="card p-5 space-y-4" aria-label="What this dataset tests">
	{#if canEdit}
		<TaskTypePicker
			value={taskType}
			onchange={(value) => {
				taskType = value;
				saved = false;
			}}
			hint="Sets the default metrics. Extraction datasets also need their fields."
		/>
		{#if taskType === "field_extraction"}
			<FieldSchemaEditor
				{fields}
				{suggested}
				onchange={(next) => {
					fields = next;
					saved = false;
				}}
			/>
		{/if}
		<div class="flex flex-wrap items-center gap-3">
			<button type="button" class="btn btn--primary text-sm" disabled={!taskType || !dirty || saving} onclick={save}>
				{saving ? "Saving…" : "Save"}
			</button>
			{#if saved}<span role="status" class="text-sm text-emerald-700 dark:text-emerald-300">Saved</span>{/if}
			{#if error}<span role="alert" class="text-sm text-danger">{error}</span>{/if}
		</div>
	{:else}
		<p class="text-sm text-slate-700 dark:text-slate-300">
			<span class="font-medium">Tests:</span> {datasetTaskTypeLabel(dataset.taskType) ?? "Not set"}
		</p>
		{#if dataset.fieldSchema?.length}
			<p class="text-sm text-slate-600 dark:text-slate-300">
				Fields: {dataset.fieldSchema.map((field) => `${field.name} (${field.type})`).join(", ")}
			</p>
		{/if}
	{/if}
</section>
