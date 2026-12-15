<script lang="ts">
	import type { ModelAccessList, ModelAccessMode } from "../../lib/find/model-access";

	interface Option {
		id: string;
		name: string;
		models: number;
	}

	interface Props {
		id: string;
		title: string;
		description: string;
		/** Noun for the items, plural ("creators", "hosting providers"). */
		noun: string;
		options: Option[];
		value: ModelAccessList;
		disabled: boolean;
		onchange: (next: ModelAccessList) => void;
	}

	let { id, title, description, noun, options, value, disabled, onchange }: Props = $props();

	let search = $state("");
	const selected = $derived(new Set(value.ids));
	/** Saved ids that are no longer in the registry still show, so they can be removed. */
	const all = $derived([
		...options,
		...value.ids.filter((key) => !options.some((option) => option.id === key)).map((key) => ({ id: key, name: key, models: 0 })),
	]);
	const shown = $derived.by(() => {
		const query = search.trim().toLowerCase();
		const matches = query
			? all.filter((option) => option.name.toLowerCase().includes(query) || option.id.includes(query))
			: all;
		return [...matches].sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)));
	});

	function setMode(mode: ModelAccessMode) {
		onchange({ ...value, mode });
	}

	function toggle(key: string, on: boolean) {
		onchange({ ...value, ids: on ? [...value.ids, key] : value.ids.filter((item) => item !== key) });
	}
</script>

<fieldset class="card p-5" aria-labelledby="{id}-title">
	<h2 id="{id}-title" class="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{description}</p>
	<div class="mt-4 flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="{title} rule">
		<label class="flex items-center gap-2">
			<input type="radio" name="{id}-mode" checked={value.mode === "deny"} {disabled} onchange={() => setMode("deny")} />
			Block the {noun} ticked below
		</label>
		<label class="flex items-center gap-2">
			<input type="radio" name="{id}-mode" checked={value.mode === "allow"} {disabled} onchange={() => setMode("allow")} />
			Allow only the {noun} ticked below
		</label>
	</div>
	<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
		{#if value.ids.length === 0}
			Nothing ticked: no restriction.
		{:else}
			{value.ids.length} ticked.
			<button type="button" class="ml-1 font-medium text-primary hover:underline disabled:opacity-60" {disabled} onclick={() => onchange({ ...value, ids: [] })}>
				Clear
			</button>
		{/if}
	</p>
	<input
		type="search"
		class="form-input mt-3 w-full text-sm"
		placeholder="Search {noun}"
		aria-label="Search {noun}"
		bind:value={search}
	/>
	<ul class="mt-2 max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-gray-800 rounded-lg border border-slate-200 dark:border-gray-700">
		{#each shown as option (option.id)}
			<li>
				<label class="flex items-center gap-3 px-3 py-2 text-sm">
					<input type="checkbox" checked={selected.has(option.id)} {disabled} onchange={(event) => toggle(option.id, event.currentTarget.checked)} />
					<span class="flex-1 min-w-0 truncate text-slate-900 dark:text-white">{option.name}</span>
					<span class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
						{option.models === 0 ? "no active models" : `${option.models} model${option.models === 1 ? "" : "s"}`}
					</span>
				</label>
			</li>
		{:else}
			<li class="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">No {noun} match.</li>
		{/each}
	</ul>
</fieldset>
