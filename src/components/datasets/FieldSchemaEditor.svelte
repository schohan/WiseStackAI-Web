<script lang="ts">
	import {
		DATASET_FIELD_MAX,
		DATASET_FIELD_TYPES,
		type DatasetField,
		type DatasetFieldType,
	} from "../../lib/dataset-task-types";

	interface Props {
		fields: DatasetField[];
		onchange: (fields: DatasetField[]) => void;
		/** Fields suggested from the cases' expected JSON. Offered when they differ from the list. */
		suggested?: DatasetField[];
		disabled?: boolean;
	}

	let { fields, onchange, suggested = [], disabled = false }: Props = $props();

	const canSuggest = $derived(
		suggested.length > 0 && JSON.stringify(suggested) !== JSON.stringify(fields),
	);

	function update(index: number, patch: Partial<DatasetField>) {
		onchange(fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
	}

	function remove(index: number) {
		onchange(fields.filter((_, i) => i !== index));
	}

	function add() {
		onchange([...fields, { name: "", type: "text" }]);
	}

	function hintFor(type: DatasetFieldType): string {
		return DATASET_FIELD_TYPES.find((option) => option.id === type)?.hint ?? "";
	}
</script>

<section class="space-y-3" aria-labelledby="field-schema-title">
	<div class="flex flex-wrap items-start justify-between gap-2">
		<div>
			<h3 id="field-schema-title" class="text-sm font-medium text-slate-900 dark:text-white">Fields to score</h3>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				Each case's expected output is a JSON object with these keys. Models are scored field by field.
			</p>
		</div>
		{#if canSuggest && !disabled}
			<button type="button" class="btn btn--secondary text-sm" onclick={() => onchange(suggested)}>
				Use {suggested.length} fields from the cases
			</button>
		{/if}
	</div>

	{#if fields.length === 0}
		<p class="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600 dark:border-gray-700 dark:text-slate-300">
			No fields yet. {suggested.length > 0 ? "Use the fields found in the cases, or add them one by one." : "Add the fields each case expects."}
		</p>
	{:else}
		<ul class="space-y-2">
			{#each fields as field, index (index)}
				<li class="flex flex-wrap items-start gap-2">
					<div class="min-w-40 flex-1">
						<label class="sr-only" for="field-name-{index}">Field name</label>
						<input
							id="field-name-{index}"
							class="form-input w-full text-sm"
							placeholder="e.g. total"
							value={field.name}
							{disabled}
							oninput={(event) => update(index, { name: event.currentTarget.value })}
						/>
					</div>
					<div class="w-36">
						<label class="sr-only" for="field-type-{index}">Field type</label>
						<select
							id="field-type-{index}"
							class="form-input w-full text-sm"
							value={field.type}
							{disabled}
							onchange={(event) => update(index, { type: event.currentTarget.value as DatasetFieldType })}
						>
							{#each DATASET_FIELD_TYPES as option (option.id)}
								<option value={option.id}>{option.label}</option>
							{/each}
						</select>
					</div>
					<button
						type="button"
						class="btn btn--ghost min-h-10 px-2 text-sm"
						{disabled}
						aria-label="Remove field {field.name || index + 1}"
						onclick={() => remove(index)}
					>Remove</button>
					<p class="w-full text-xs text-slate-500 dark:text-slate-400">{hintFor(field.type)}</p>
				</li>
			{/each}
		</ul>
	{/if}

	{#if !disabled && fields.length < DATASET_FIELD_MAX}
		<button type="button" class="btn btn--ghost text-sm" onclick={add}>Add field</button>
	{/if}
</section>
