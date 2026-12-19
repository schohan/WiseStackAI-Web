<script lang="ts">
	import { getPromptVersion, listPromptTemplates, type PromptTemplateRecord } from "../../../prompt-template-api";
	import { describeMissingSlots, templateSlots } from "../../../prompt-template-render";

	type PromptChoice = { templateId: string; version: number } | null;

	interface Props {
		orgId: string;
		projectId: string;
		/** The benchmark's prompt; null for none. */
		value: PromptChoice;
		/** The project's default prompt, labelled in the list. */
		projectDefault?: { templateId: string; version: number } | null;
		/** How many of the cases this run sends fill each of the prompt's blanks. */
		slots?: { cases: number; slots: Record<string, number> } | null;
		disabled?: boolean;
		onchange: (choice: PromptChoice) => void;
		/** Called with a reason when the run can't use the prompt, or null when it can. */
		onproblem?: (problem: string | null) => void;
	}

	let { orgId, projectId, value, projectDefault = null, slots = null, disabled = false, onchange, onproblem }: Props = $props();
	const fieldId = $props.id();

	let prompts = $state<PromptTemplateRecord[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let body = $state<string | null>(null);
	let bodyError = $state<string | null>(null);

	const selected = $derived(value ? prompts.find((prompt) => prompt.id === value.templateId) ?? null : null);
	const versions = $derived(selected?.versions.map((entry) => entry.version) ?? (value ? [value.version] : []));
	const problem = $derived.by(() => {
		if (!body || !slots) return null;
		const { cases, slots: filled } = slots;
		const missing = templateSlots(body).flatMap((slot) => ((filled[slot] ?? 0) < cases ? [{ slot, cases: cases - (filled[slot] ?? 0) }] : []));
		return missing.length ? describeMissingSlots(missing, cases) : null;
	});

	$effect(() => {
		onproblem?.(bodyError ?? (value && body === null ? "The prompt is still loading." : problem));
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

<fieldset id="run-prompt" tabindex="-1" class="outline-none">
	<legend class="card-title">Prompt</legend>
	<p class="mb-2 text-xs text-ink-subtle">
		Sent with every case, on this run and on re-runs of this benchmark. A new version is only used once you pick it.
	</p>
	{#if loading}
		<p class="text-sm text-ink-subtle">Loading prompts…</p>
	{:else}
		<div class="grid gap-2 sm:max-w-lg sm:grid-cols-[minmax(0,1fr)_auto]">
			<label class="sr-only" for="{fieldId}-prompt">Prompt</label>
			<select
				id="{fieldId}-prompt"
				class="form-select"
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
					class="form-select"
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
			<p role="alert" class="text-error mt-2">{loadError}</p>
		{/if}
		{#if value && selected && value.version < selected.version}
			<p class="mt-2 text-xs text-ink-muted">v{selected.version} is the latest version of this prompt.</p>
		{/if}
		{#if bodyError}
			<p role="alert" class="text-error mt-2">{bodyError}</p>
		{:else if body}
			<details class="mt-2">
				<summary class="cursor-pointer link text-xs">Show the prompt</summary>
				<pre class="mt-1 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere rounded bg-surface-muted p-3 text-xs">{body}</pre>
			</details>
		{/if}
		{#if problem}
			<p role="alert" class="notice notice--warning mt-2">{problem}</p>
		{/if}
	{/if}
</fieldset>
