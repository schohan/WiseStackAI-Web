<script lang="ts">
	interface Props {
		data: unknown;
		title?: string;
		maxHeight?: string;
	}

	let { data, title, maxHeight = "24rem" }: Props = $props();

	let copied = $state(false);

	const text = $derived(JSON.stringify(data, null, 2));

	async function copyJson() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// ignore
		}
	}
</script>

<div class="rounded-lg border border-slate-200 dark:border-gray-700 overflow-hidden">
	<div class="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800/50 px-3 py-2">
		<span class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
			{title ?? "JSON"}
		</span>
		<button
			type="button"
			onclick={copyJson}
			class="text-xs text-brand-600 dark:text-brand-400 hover:underline"
		>
			{copied ? "Copied" : "Copy"}
		</button>
	</div>
	<pre
		class="overflow-auto bg-white dark:bg-gray-900 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200"
		style:max-height={maxHeight}
	>{text}</pre>
</div>
