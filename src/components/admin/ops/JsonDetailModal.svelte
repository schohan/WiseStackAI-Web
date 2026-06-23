<script lang="ts">
	import JsonBlock from "./JsonBlock.svelte";

	interface Props {
		open: boolean;
		title: string;
		data: unknown;
		onClose: () => void;
	}

	let { open, title, data, onClose }: Props = $props();
</script>

{#if open}
	<div class="fixed inset-0 z-[60] flex items-center justify-center p-4">
		<button type="button" class="absolute inset-0 bg-black/50" aria-label="Close" onclick={onClose}></button>
		<div
			class="relative flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg bg-white dark:bg-gray-900 shadow-xl"
			role="dialog"
			aria-modal="true"
			aria-labelledby="json-modal-title"
		>
			<div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-700 px-4 py-3">
				<h2 id="json-modal-title" class="text-sm font-semibold truncate">{title}</h2>
				<button
					type="button"
					onclick={onClose}
					class="rounded-md px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-gray-800"
				>
					Close
				</button>
			</div>
			<div class="flex-1 overflow-y-auto p-4">
				<JsonBlock data={data} maxHeight="none" />
			</div>
		</div>
	</div>
{/if}
