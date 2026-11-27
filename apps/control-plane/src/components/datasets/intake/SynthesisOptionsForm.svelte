<script lang="ts">
	interface Props {
		maxGoldensPerContext: number;
		includeExpectedOutput: boolean;
		creditsEstimated: number;
		onmaxchange: (v: number) => void;
		onincludechange: (v: boolean) => void;
	}

	let {
		maxGoldensPerContext,
		includeExpectedOutput,
		creditsEstimated,
		onmaxchange,
		onincludechange,
	}: Props = $props();
</script>

<div class="card p-5 space-y-4">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Synthesis options</h2>

	<div>
		<label for="max-goldens" class="block text-sm text-slate-700 dark:text-slate-300 mb-1">
			Max goldens per context
		</label>
		<input
			id="max-goldens"
			type="number"
			min="1"
			max="20"
			class="form-input w-24"
			value={maxGoldensPerContext}
			oninput={(e) => onmaxchange(Number((e.currentTarget as HTMLInputElement).value) || 2)}
		/>
	</div>

	<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
		<input
			type="checkbox"
			checked={includeExpectedOutput}
			onchange={(e) => onincludechange((e.currentTarget as HTMLInputElement).checked)}
		/>
		Generate expected outputs
	</label>

	<p class="text-xs text-slate-500">Estimated cost: <strong>{creditsEstimated}</strong> credits</p>
</div>
