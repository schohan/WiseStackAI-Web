<script lang="ts">
	import { updateWorkspace } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		name: string;
		/** heading = page title, inline = body text, icon = pencil on list rows */
		variant?: "heading" | "inline" | "icon";
		initialEditing?: boolean;
		onsaved?: (name: string) => void;
		oncancel?: () => void;
	}

	let {
		orgId,
		workspaceId,
		name,
		variant = "inline",
		initialEditing = false,
		onsaved,
		oncancel,
	}: Props = $props();

	let editing = $state(initialEditing);
	let draft = $state(name);
	let saving = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (!editing) {
			draft = name;
		}
	});

	function startEdit(event?: Event) {
		event?.preventDefault();
		event?.stopPropagation();
		draft = name;
		error = null;
		editing = true;
	}

	function cancel(event?: Event) {
		event?.preventDefault();
		event?.stopPropagation();
		draft = name;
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
		if (trimmed === name) {
			editing = false;
			return;
		}

		saving = true;
		error = null;
		try {
			const workspace = await updateWorkspace(orgId, workspaceId, { name: trimmed });
			onsaved?.(workspace.name);
			editing = false;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to rename workspace";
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
		onclick={(event) => event.stopPropagation()}
	>
		<div class="flex items-center gap-2 min-w-0">
			<input
				type="text"
				class="form-input text-sm min-w-0 flex-1 {variant === 'heading' ? 'text-lg font-semibold' : ''}"
				bind:value={draft}
				disabled={saving}
				maxlength={120}
				aria-label="Workspace name"
				onkeydown={onKeydown}
			/>
			<button
				type="button"
				class="btn btn--primary text-xs shrink-0"
				disabled={saving || !draft.trim()}
				onclick={save}
			>
				{saving ? "Saving…" : "Save"}
			</button>
			<button type="button" class="btn btn--ghost text-xs shrink-0" disabled={saving} onclick={cancel}>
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
			class="inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-gray-800 shrink-0"
			aria-label="Rename workspace"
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
		aria-label="Rename workspace"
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
		<button
			type="button"
			class="text-xs text-brand-600 hover:text-brand-500 font-medium shrink-0"
			onclick={startEdit}
		>
			Rename
		</button>
	</div>
{/if}
