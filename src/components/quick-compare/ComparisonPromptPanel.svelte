<script lang="ts">
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	/** What was asked: a one-line preview that opens in place to the full prompt, files and context. */
	interface Props {
		orgId: string;
		trial: QuickCompareRecord;
		/** The page title. With no name it is the prompt, which then isn't repeated here. */
		title: string;
		onCopy: (text: string) => void;
	}

	let { orgId, trial, title, onCopy }: Props = $props();

	let expanded = $state(false);
	const panelId = $props.id();
	const files = $derived(trial.attachments ?? []);
	const repeatsTitle = $derived(trial.prompt.trim() === title.trim());
	const hasMore = $derived(files.length > 0 || Boolean(trial.context || trial.promptProvenance || trial.planningScenario));
	const extras = $derived([
		files.length > 0 ? `${files.length} ${files.length === 1 ? "file" : "files"}` : null,
		trial.context ? "context" : null,
	].filter(Boolean).join(" · "));
	const fileUrl = (fileId: string) => `/api/orgs/${orgId}/datasets/files/${fileId}`;
</script>

{#if !repeatsTitle || hasMore}
<section class="panel panel--muted mb-5 p-0" aria-label="Prompt">
	<div class="flex items-center gap-3 px-4 py-3">
		<span class="eyebrow shrink-0">Prompt</span>
		{#if expanded}
			<span class="flex-1"></span>
		{:else}
			<p class="min-w-0 flex-1 truncate text-sm text-ink">{repeatsTitle ? extras : trial.prompt}</p>
		{/if}
		{#if files.length > 0 && !expanded}
			<span class="hidden shrink-0 items-center gap-1 sm:flex" aria-label="{files.length} attached {files.length === 1 ? 'file' : 'files'}">
				{#each files.slice(0, 3) as file (file.fileId)}
					{#if file.mimeType.startsWith("image/")}
						<img src={fileUrl(file.fileId)} alt="" class="size-7 rounded border border-line bg-surface object-cover" />
					{:else}
						<span class="inline-grid size-7 place-items-center rounded border border-line bg-surface text-[10px] text-ink-subtle">FILE</span>
					{/if}
				{/each}
				{#if files.length > 3}<span class="text-xs text-ink-subtle">+{files.length - 3}</span>{/if}
			</span>
		{/if}
		<button
			type="button"
			class="btn btn--ghost btn--sm shrink-0"
			aria-expanded={expanded}
			aria-controls={panelId}
			onclick={() => (expanded = !expanded)}
		>
			{expanded ? "Hide" : repeatsTitle ? "Show details" : "Show full prompt"}
		</button>
	</div>

	{#if expanded}
		<div id={panelId} class="space-y-3 border-t border-line px-4 py-3 text-sm">
			<p class="max-h-80 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-ink">{trial.prompt}</p>
			{#if files.length > 0}
				<div>
					<p class="text-xs font-semibold text-ink-muted">Attached {files.length === 1 ? "file" : `files (${files.length})`}</p>
					<ul class="mt-1.5 flex flex-wrap gap-2">
						{#each files as file (file.fileId)}
							<li>
								{#if file.mimeType.startsWith("image/")}
									<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" title={file.name}>
										<img src={fileUrl(file.fileId)} alt="Attached: {file.name}" class="max-h-40 rounded border border-line bg-surface" />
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
					<p class="text-xs font-semibold text-ink-muted">Context</p>
					<p class="mt-1 wrap-anywhere whitespace-pre-wrap text-ink">{trial.context}</p>
				</div>
			{/if}
			{#if trial.promptProvenance || trial.planningScenario || trial.runner === "mock"}
				<div class="space-y-1 text-xs text-ink-muted">
					{#if trial.promptProvenance}<p>{trial.promptProvenance}</p>{/if}
					{#if trial.planningScenario}<p>Projected with {trial.planningScenario.name}.</p>{/if}
					{#if trial.runner === "mock"}<p>Mock run: no provider was called.</p>{/if}
				</div>
			{/if}
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => onCopy(trial.prompt)}>Copy prompt</button>
		</div>
	{/if}
</section>
{/if}
