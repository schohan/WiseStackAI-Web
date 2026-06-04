<script lang="ts">
	export type DecisionTier = "performance" | "budget" | "balanced";

	interface Props {
		tier: DecisionTier;
		tierLabel: string;
		linkedPresetId: string;
		onconfirm: (reason: string) => Promise<void>;
		onclose: () => void;
	}

	let { tierLabel, linkedPresetId, onconfirm, onclose }: Props = $props();

	let reason = $state("");
	let error = $state<string | null>(null);
	let submitting = $state(false);

	async function handleConfirm() {
		if (submitting) return;
		submitting = true;
		error = null;
		try {
			await onconfirm(reason.trim());
			onclose();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to record decision";
		} finally {
			submitting = false;
		}
	}
</script>

<div class="modal" role="dialog" aria-modal="true">
	<div class="modal-panel max-w-md">
		<div class="modal-header">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Record decision</h2>
			<button class="btn btn--ghost p-1" type="button" onclick={onclose} disabled={submitting}>
				Close
			</button>
		</div>
		<div class="modal-body space-y-4">
			<p class="text-sm text-slate-600 dark:text-slate-400">
				{#if linkedPresetId}
					Confirm the {tierLabel} tier as the <strong>saved model</strong> for this scenario. This is
					recorded on your workspace and in decision history.
				{:else}
					Select the {tierLabel} recommendation. This will appear in Decision History.
				{/if}
			</p>
			<textarea
				class="form-input"
				rows="3"
				placeholder="Optional reason"
				bind:value={reason}
				disabled={submitting}
			></textarea>
			{#if error}
				<p class="text-sm text-danger">{error}</p>
			{/if}
		</div>
		<div class="modal-footer">
			<button class="btn btn--secondary" type="button" onclick={onclose} disabled={submitting}>
				Cancel
			</button>
			<button
				class="btn btn--primary"
				type="button"
				onclick={handleConfirm}
				disabled={submitting}
			>
				{submitting ? "Saving…" : "Confirm Selection"}
			</button>
		</div>
	</div>
</div>
