<script lang="ts">
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	/** What was asked: a one-line preview that opens in place to the full prompt, files and context. */
	interface Props {
		orgId: string;
		trial: QuickCompareRecord;
		onCopy: (text: string) => void;
	}

	let { orgId, trial, onCopy }: Props = $props();

	let expanded = $state(false);
	const panelId = $props.id();
	const files = $derived(trial.attachments ?? []);
	const fileUrl = (fileId: string) => `/api/orgs/${orgId}/datasets/files/${fileId}`;
</script>

<section class="mb-5 rounded-xl border border-slate-200 bg-slate-50 dark:border-gray-800 dark:bg-gray-900/60" aria-label="Prompt">
	<div class="flex items-center gap-3 px-4 py-3">
		<span class="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Prompt</span>
		{#if expanded}
			<span class="flex-1"></span>
		{:else}
			<p class="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">{trial.prompt}</p>
		{/if}
		{#if files.length > 0 && !expanded}
			<span class="hidden shrink-0 items-center gap-1 sm:flex" aria-label="{files.length} attached {files.length === 1 ? 'file' : 'files'}">
				{#each files.slice(0, 3) as file (file.fileId)}
					{#if file.mimeType.startsWith("image/")}
						<img src={fileUrl(file.fileId)} alt="" class="size-7 rounded border border-slate-200 bg-white object-cover dark:border-gray-700" />
					{:else}
						<span class="inline-grid size-7 place-items-center rounded border border-slate-200 bg-white text-[10px] text-slate-500 dark:border-gray-700 dark:bg-gray-900">FILE</span>
					{/if}
				{/each}
				{#if files.length > 3}<span class="text-xs text-slate-500">+{files.length - 3}</span>{/if}
			</span>
		{/if}
		<button
			type="button"
			class="btn btn--ghost btn--sm shrink-0"
			aria-expanded={expanded}
			aria-controls={panelId}
			onclick={() => (expanded = !expanded)}
		>
			{expanded ? "Hide" : "Show full prompt"}
		</button>
	</div>

	{#if expanded}
		<div id={panelId} class="space-y-3 border-t border-slate-200 px-4 py-3 text-sm dark:border-gray-800">
			<p class="max-h-80 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-slate-800 dark:text-slate-100">{trial.prompt}</p>
			{#if files.length > 0}
				<div>
					<p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Attached {files.length === 1 ? "file" : `files (${files.length})`}</p>
					<ul class="mt-1.5 flex flex-wrap gap-2">
						{#each files as file (file.fileId)}
							<li>
								{#if file.mimeType.startsWith("image/")}
									<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" title={file.name}>
										<img src={fileUrl(file.fileId)} alt="Attached: {file.name}" class="max-h-40 rounded border border-slate-200 bg-white dark:border-gray-700" />
									</a>
								{:else}
									<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="link">{file.name}</a>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			{#if trial.context}
				<div>
					<p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Context</p>
					<p class="mt-1 wrap-anywhere whitespace-pre-wrap text-slate-800 dark:text-slate-100">{trial.context}</p>
				</div>
			{/if}
			{#if trial.promptProvenance || trial.planningScenario || trial.runner === "mock"}
				<div class="space-y-1 text-xs text-slate-600 dark:text-slate-400">
					{#if trial.promptProvenance}<p>{trial.promptProvenance}</p>{/if}
					{#if trial.planningScenario}<p>Projected with {trial.planningScenario.name}.</p>{/if}
					{#if trial.runner === "mock"}<p>Mock run: no provider was called.</p>{/if}
				</div>
			{/if}
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => onCopy(trial.prompt)}>Copy prompt</button>
		</div>
	{/if}
</section>
