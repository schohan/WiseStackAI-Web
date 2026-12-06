<script lang="ts">
	import { getPromptVersion, listPromptTemplates, type PromptTemplateRecord } from "../../../prompt-template-api";
	import { describeMissingSlots, missingTemplateSlots, type TemplateCase } from "../../../prompt-template-render";

	type PromptChoice = { templateId: string; version: number } | null;

	interface Props {
		orgId: string;
		projectId: string;
		/** The benchmark's prompt; null for none. */
		value: PromptChoice;
		/** The project's default prompt, labelled in the list. */
		projectDefault?: { templateId: string; version: number } | null;
		/** Cases to check the prompt's slots against (may be a first page of the dataset). */
		samples?: TemplateCase[];
		disabled?: boolean;
		onchange: (choice: PromptChoice) => void;
		/** Called with a reason when the dataset can't fill the prompt, or null when it can. */
		onproblem?: (problem: string | null) => void;
	}

	let { orgId, projectId, value, projectDefault = null, samples = [], disabled = false, onchange, onproblem }: Props = $props();
	const fieldId = $props.id();

	let prompts = $state<PromptTemplateRecord[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let body = $state<string | null>(null);
	let bodyError = $state<string | null>(null);

	const selected = $derived(value ? prompts.find((prompt) => prompt.id === value.templateId) ?? null : null);
	const versions = $derived(selected?.versions.map((entry) => entry.version) ?? (value ? [value.version] : []));
	const problem = $derived.by(() => {
		if (!body || samples.length === 0) return null;
		const missing = missingTemplateSlots(body, samples);
		return missing.length ? describeMissingSlots(missing, samples.length) : null;
	});

	$effect(() => {
		onproblem?.(problem);
	});

	$effect(() => {
		const project = projectId;
		loading = true;
		loadError = null;
		void listPromptTemplates(orgId, { projectId: project, limit: 100 })
			.then((list) => {
				prompts = list.items;
			})
			.catch(() => {
				prompts = [];
				loadError = "Couldn't load this project's prompts.";
			})
			.finally(() => {
				loading = false;
			});
	});

	$effect(() => {
		const choice = value;
		body = null;
		bodyError = null;
		if (!choice) return;
		void getPromptVersion(orgId, choice.templateId, choice.version)
			.then((version) => {
				if (value?.templateId === choice.templateId && value.version === choice.version) body = version.body;
			})
			.catch(() => {
				bodyError = "This prompt version can't be read. It may have been deleted; pick another.";
			});
	});

	function pickPrompt(id: string) {
		if (!id) return onchange(null);
		const prompt = prompts.find((item) => item.id === id);
		if (prompt) onchange({ templateId: prompt.id, version: prompt.version });
	}

	function isDefault(id: string, version?: number): boolean {
		return Boolean(projectDefault && projectDefault.templateId === id && (version === undefined || projectDefault.version === version));
	}
</script>

<fieldset class="mb-5">
	<legend class="text-sm font-semibold text-slate-900 dark:text-white mb-1">Prompt</legend>
	<p class="mb-2 text-xs text-slate-500 dark:text-slate-400">
		Sent with every case, on this run and on re-runs of this benchmark. A new version is only used once you pick it.
	</p>
	{#if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading prompts…</p>
	{:else}
		<div class="flex flex-wrap gap-2">
			<label class="sr-only" for="{fieldId}-prompt">Prompt</label>
			<select
				id="{fieldId}-prompt"
				class="form-input max-w-sm"
				value={value?.templateId ?? ""}
				{disabled}
				onchange={(event) => pickPrompt((event.currentTarget as HTMLSelectElement).value)}
			>
				<option value="">No prompt (send the dataset inputs as they are)</option>
				{#each prompts as prompt (prompt.id)}
					<option value={prompt.id}>{prompt.name}{isDefault(prompt.id) ? " · project default" : ""}</option>
				{/each}
				{#if value && !selected}
					<option value={value.templateId}>Prompt no longer listed</option>
				{/if}
			</select>
			{#if value}
				<label class="sr-only" for="{fieldId}-version">Version</label>
				<select
					id="{fieldId}-version"
					class="form-input w-auto"
					value={String(value.version)}
					{disabled}
					onchange={(event) => onchange({ templateId: value.templateId, version: Number((event.currentTarget as HTMLSelectElement).value) })}
				>
					{#each versions as version (version)}
						<option value={String(version)}>v{version}{version === selected?.version ? " (latest)" : ""}</option>
					{/each}
				</select>
			{/if}
		</div>
		{#if loadError}
			<p role="alert" class="mt-2 text-sm text-danger">{loadError}</p>
		{/if}
		{#if value && selected && value.version < selected.version}
			<p class="mt-2 text-xs text-slate-600 dark:text-slate-400">v{selected.version} is the latest version of this prompt.</p>
		{/if}
		{#if bodyError}
			<p role="alert" class="mt-2 text-sm text-danger">{bodyError}</p>
		{:else if body}
			<details class="mt-2">
				<summary class="cursor-pointer text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">Show the prompt</summary>
				<pre class="mt-1 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere rounded bg-slate-50 p-3 text-xs dark:bg-gray-800">{body}</pre>
			</details>
		{/if}
		{#if problem}
			<p role="alert" class="mt-2 text-sm text-amber-800 dark:text-amber-200">{problem}</p>
		{/if}
	{/if}
</fieldset>
