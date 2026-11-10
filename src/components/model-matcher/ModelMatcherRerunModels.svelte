<script lang="ts">
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";

	interface SelectedModel {
		inferenceId: string;
		displayName: string;
	}

	interface Props {
		selected: SelectedModel[];
		disabled?: boolean;
		onchange: (next: SelectedModel[]) => void;
	}

	const MAX_MODELS = 25;

	let { selected, disabled = false, onchange }: Props = $props();

	let catalog = $state<RegistryModelForMatch[]>([]);
	let query = $state("");
	let loadError = $state<string | null>(null);

	$effect(() => {
		let cancelled = false;
		void fetchActiveInferenceModelsForSelection()
			.then((models) => {
				if (!cancelled) catalog = models;
			})
			.catch((err) => {
				if (!cancelled) {
					loadError = err instanceof Error ? err.message : "Failed to load models";
				}
			});
		return () => {
			cancelled = true;
		};
	});

	const matches = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return [];
		const taken = new Set(selected.map((model) => model.inferenceId));
		return catalog
			.filter((model) => {
				if (taken.has(model.identifier)) return false;
				return (
					model.displayName.toLowerCase().includes(needle) ||
					model.identifier.toLowerCase().includes(needle)
				);
			})
			.slice(0, 8);
	});

	function remove(inferenceId: string) {
		onchange(selected.filter((model) => model.inferenceId !== inferenceId));
	}

	function add(model: RegistryModelForMatch) {
		if (selected.some((item) => item.inferenceId === model.identifier)) return;
		if (selected.length >= MAX_MODELS) return;
		onchange([
			...selected,
			{ inferenceId: model.identifier, displayName: model.displayName },
		]);
		query = "";
	}
</script>

<div class="mt-3">
	<p class="text-sm font-medium text-slate-900 dark:text-white">Models for the next run</p>
	<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
		Add or remove models, then run again. Each finished run keeps the models it used.
	</p>
	{#if selected.length === 0}
		<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">No models selected.</p>
	{:else}
		<ul class="mt-2 flex flex-wrap gap-2">
			{#each selected as model (model.inferenceId)}
				<li
					class="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 py-1 pl-2.5 pr-1 text-xs text-slate-800 dark:border-gray-600 dark:bg-gray-800 dark:text-slate-100"
				>
					<span>{model.displayName}</span>
					<button
						type="button"
						class="rounded-full px-1.5 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-gray-700 dark:hover:text-white"
						aria-label="Remove {model.displayName}"
						disabled={disabled}
						onclick={() => remove(model.inferenceId)}
					>
						×
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="relative mt-2 max-w-md">
		<label class="sr-only" for="matcher-add-model">Add a model</label>
		<input
			id="matcher-add-model"
			type="search"
			bind:value={query}
			disabled={disabled || selected.length >= MAX_MODELS}
			placeholder={selected.length >= MAX_MODELS ? "Model limit reached" : "Search models to add"}
			class="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-slate-100"
			role="combobox"
			aria-expanded={matches.length > 0}
			aria-controls="matcher-add-model-list"
			aria-autocomplete="list"
		/>
		{#if matches.length > 0}
			<ul
				id="matcher-add-model-list"
				role="listbox"
				class="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
			>
				{#each matches as model (model.identifier)}
					<li role="presentation">
						<button
							type="button"
							role="option"
							aria-selected="false"
							class="block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-gray-800"
							onclick={() => add(model)}
						>
							<span class="font-medium">{model.displayName}</span>
							<span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
								{model.identifier}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if loadError}
		<p class="mt-1 text-xs text-red-600">{loadError}</p>
	{/if}
</div>
