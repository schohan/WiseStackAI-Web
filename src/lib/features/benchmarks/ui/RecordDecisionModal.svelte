<script lang="ts">
	import { onMount } from "svelte";
	import WorkloadPrompt from "../../../../components/finops/WorkloadPrompt.svelte";

	interface Props {
		orgId: string;
		modelName: string;
		linkedProjectId: string;
		/** Someone else approves it. When not, a project's choice is final and needs a reason. */
		approvalRequired: boolean;
		onconfirm: (reason: string) => Promise<void>;
		onclose: () => void;
	}

	let { orgId, modelName, linkedProjectId, approvalRequired, onconfirm, onclose }: Props = $props();
	const dialogId = $props.id();
	let dialog: HTMLDialogElement;

	const waits = $derived(Boolean(linkedProjectId) && approvalRequired);
	const needsReason = $derived(Boolean(linkedProjectId) && !approvalRequired);

	let reason = $state("");
	let error = $state<string | null>(null);
	let submitting = $state(false);
	let estimate = $state<WorkloadPrompt>();

	onMount(() => {
		dialog.showModal();
		return () => { if (dialog.open) dialog.close(); };
	});

	async function handleConfirm() {
		if (submitting) return;
		if (needsReason && !reason.trim()) {
			error = "Write why you chose this model.";
			return;
		}
		submitting = true;
		error = null;
		try {
			if (estimate && !(await estimate.settle())) return;
			await onconfirm(reason.trim());
			dialog.close();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to record decision";
		} finally {
			submitting = false;
		}
	}
</script>

<dialog
	bind:this={dialog}
	class="modal-panel m-auto w-[calc(100%_-_2rem)] max-w-md text-slate-900 backdrop:bg-black/60 dark:text-white"
	aria-labelledby={`${dialogId}-title`}
	oncancel={(event) => { if (submitting) event.preventDefault(); }}
	{onclose}
>
	<div class="modal-header">
		<h2 id={`${dialogId}-title`} class="text-lg font-semibold">{waits ? "Submit model for approval" : "Record model decision"}</h2>
	</div>
	<div class="modal-body space-y-4">
		<p class="wrap-anywhere font-medium">{modelName}</p>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{#if waits}
				A reviewer with approval rights must approve this choice. Once approved, it becomes the monitoring baseline for drift alerts. Your choice will be saved in decision history.
			{:else if linkedProjectId}
				This becomes the project's approved model for its scenario, and the one you can watch for changes. Your name and reason are kept in decision history.
			{:else}
				Your choice will be saved in decision history.
			{/if}
		</p>
		<label class="block text-sm font-medium">
			{needsReason ? "Why this model?" : "Reason (optional)"}
			<textarea class="form-input mt-1 w-full" rows="3" bind:value={reason} disabled={submitting}></textarea>
		</label>
		{#if linkedProjectId}
			<WorkloadPrompt bind:this={estimate} {orgId} projectId={linkedProjectId} why="Without an estimate, the decision has no monthly cost and a cost limit can't be checked." />
		{/if}
		{#if error}
			<p role="alert" class="text-sm text-danger">{error}</p>
		{/if}
	</div>
	<div class="modal-footer">
		<button class="btn btn--secondary" type="button" onclick={() => dialog.close()} disabled={submitting}>
			Cancel
		</button>
		<button aria-busy={submitting}
			class="btn btn--primary"
			type="button"
			onclick={handleConfirm}
			disabled={submitting}
		>
			{#if waits}{submitting ? "Submitting…" : "Submit for approval"}{:else}{submitting ? "Saving…" : "Save decision"}{/if}
		</button>
	</div>
</dialog>
