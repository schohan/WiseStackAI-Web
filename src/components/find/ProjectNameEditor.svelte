<script lang="ts">
	import { updateProject } from "../../lib/find/project-api";
	import type { Project } from "../../lib/find";

	interface Props {
		orgId: string;
		projectId: string;
		name: string;
		description?: string;
		allowDescription?: boolean;
		/** heading = page title, inline = body text, icon = pencil on list rows */
		variant?: "heading" | "inline" | "icon";
		initialEditing?: boolean;
		onsaved?: (project: Project) => void;
		oncancel?: () => void;
	}

	let {
		orgId,
		projectId,
		name,
		description = "",
		allowDescription = false,
		variant = "inline",
		initialEditing = false,
		onsaved,
		oncancel,
	}: Props = $props();

	let initialized = $state(false);
	let editing = $state(false);
	let draft = $state("");
	let draftDescription = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (!initialized) {
			editing = initialEditing;
			draft = name;
			draftDescription = description;
			initialized = true;
		} else if (!editing) {
			draft = name;
			draftDescription = description;
		}
	});

	function startEdit(event?: Event) {
		event?.preventDefault();
		event?.stopPropagation();
		draft = name;
		draftDescription = description;
		error = null;
		editing = true;
	}

	function cancel(event?: Event) {
		event?.preventDefault();
		event?.stopPropagation();
		draft = name;
		draftDescription = description;
		error = null;
		editing = false;
		oncancel?.();
	}

	async function save(event?: Event) {
		event?.preventDefault();
		event?.stopPropagation();
		const trimmed = draft.trim();
		if (!trimmed) {
			error = "Name is required";
			return;
		}
		const trimmedDescription = draftDescription.trim();
		if (trimmed === name && (!allowDescription || trimmedDescription === description)) {
			editing = false;
			oncancel?.();
			return;
		}

		saving = true;
		error = null;
		try {
			const project = await updateProject(orgId, projectId, {
				name: trimmed,
				...(allowDescription ? { description: trimmedDescription } : {}),
			});
			onsaved?.(project);
			editing = false;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to update project";
		} finally {
			saving = false;
		}
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === "Enter") {
			event.preventDefault();
			void save();
		}
		if (event.key === "Escape") {
			cancel();
		}
	}
</script>

{#if editing}
	<div
		class="flex flex-col gap-1 min-w-0 {variant === 'heading' ? 'w-full max-w-md' : ''}"
		role="presentation"
		onclick={(event) => event.stopPropagation()}
		onkeydown={(event) => event.stopPropagation()}
	>
		<div class="flex items-start gap-2 min-w-0">
			<div class="flex flex-col gap-2 min-w-0 flex-1">
				<input
					type="text"
					class="form-input text-sm min-w-0 flex-1 {variant === 'heading' ? 'text-lg font-semibold' : ''}"
					bind:value={draft}
					disabled={saving}
					maxlength={120}
					aria-label="Project name"
					onkeydown={onKeydown}
				/>
				{#if allowDescription}
					<textarea
						class="form-input text-sm min-h-20 resize-y"
						bind:value={draftDescription}
						disabled={saving}
						maxlength={500}
						aria-label="Project description"
						placeholder="Add a short description"
						onkeydown={(event) => {
							if (event.key === "Escape") cancel();
						}}
					></textarea>
				{/if}
			</div>
			<button aria-busy={saving}
				type="button"
				class="btn btn--primary btn--sm shrink-0"
				disabled={saving || !draft.trim()}
				onclick={save}
			>
				{saving ? "Saving…" : "Save"}
			</button>
			<button type="button" class="btn btn--ghost btn--sm shrink-0" disabled={saving} onclick={cancel}>
				Cancel
			</button>
		</div>
		{#if error}
			<p class="text-xs text-danger" role="alert">{error}</p>
		{/if}
	</div>
{:else if variant === "heading"}
	<div class="flex items-center gap-2 min-w-0">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white truncate">{name}</h1>
		<button
			type="button"
			class="inline-flex items-center justify-center rounded-md p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-gray-800 shrink-0"
			aria-label="Rename project"
			title="Rename project"
			onclick={startEdit}
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
				/>
			</svg>
		</button>
	</div>
{:else if variant === "icon"}
	<button
		type="button"
		class="inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-gray-800 shrink-0 transition-opacity"
		aria-label="Rename project"
		onclick={startEdit}
	>
		<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
			/>
		</svg>
	</button>
{:else}
	<div class="flex items-center gap-2 min-w-0">
		<p class="text-sm font-medium text-slate-900 dark:text-white truncate">{name}</p>
	</div>
{/if}
