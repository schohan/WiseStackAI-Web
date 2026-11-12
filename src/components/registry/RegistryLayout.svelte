<script lang="ts">
	import type { Snippet } from "svelte";

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<div class="max-w-[90rem] mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="mb-5">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Registry</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Browse the inference catalog. Named lists of models are managed in
			<a href="/app/collections" class="font-medium text-brand-600 hover:text-brand-500">Model Collections</a>.
		</p>
	</div>

	{@render children()}
</div>
