<script lang="ts">
	/**
	 * Asks before an action that can't be undone (delete, discard), in place of the browser's
	 * `confirm()`. A native modal `<dialog>`: focus stays inside, Escape cancels.
	 *
	 *   <ConfirmDialog bind:open title="Delete “X”?" confirmLabel="Delete" tone="danger" onconfirm={remove}>
	 *     This permanently removes the benchmark and its runs.
	 *   </ConfirmDialog>
	 */
	import type { Snippet } from "svelte";

	interface Props {
		open: boolean;
		title: string;
		confirmLabel: string;
		/** For the button that changes nothing. Name it when the action is itself a cancellation. */
		dismissLabel?: string;
		/** "danger" makes the confirm button red. */
		tone?: "default" | "danger";
		/** Disables both buttons while the action runs. */
		busy?: boolean;
		onconfirm: () => void;
		children?: Snippet;
	}

	let { open = $bindable(), title, confirmLabel, dismissLabel = "Cancel", tone = "default", busy = false, onconfirm, children }: Props = $props();

	const titleId = $props.id();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby={titleId}
	class="dialog"
	onclose={() => (open = false)}
>
	<h2 id={titleId} class="section-title">{title}</h2>
	{#if children}
		<div class="mt-2 text-sm text-ink-muted">{@render children()}</div>
	{/if}
	<div class="mt-5 flex justify-end gap-2">
		<button type="button" class="btn btn--secondary" disabled={busy} onclick={() => (open = false)}>{dismissLabel}</button>
		<button type="button" class="btn {tone === 'danger' ? 'btn--danger' : 'btn--primary'}" aria-busy={busy} disabled={busy} onclick={onconfirm}>
			{confirmLabel}
		</button>
	</div>
</dialog>
