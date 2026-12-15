<script lang="ts">
	let {
		id,
		label,
		min = 0,
		max = 100,
		step = 1,
		value = $bindable(0),
		formatValue = (n: number) => String(n),
		onchange,
	}: {
		id: string;
		label: string;
		min?: number;
		max?: number;
		step?: number;
		value: number;
		formatValue?: (n: number) => string;
		onchange?: () => void;
	} = $props();

	let display = $derived(formatValue(value));

	function handleInput(e: Event) {
		value = Number((e.target as HTMLInputElement).value);
		onchange?.();
	}
</script>

<div class="space-y-2">
	<div class="flex items-center justify-between gap-2">
		<label for={id} class="text-sm font-medium text-slate-700 dark:text-slate-300">
			{label}
		</label>
		<span
			class="text-xs font-semibold tabular-nums text-slate-900 dark:text-white min-w-[4rem] text-right"
			aria-live="polite"
		>
			{display}
		</span>
	</div>
	<input
		{id}
		type="range"
		class="filter-range"
		{min}
		{max}
		{step}
		{value}
		oninput={handleInput}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={value}
		aria-valuetext={display}
	/>
</div>

<style>
	.filter-range {
		width: 100%;
		height: 0.375rem;
		border-radius: 9999px;
		appearance: none;
		cursor: pointer;
		background: #e2e8f0;
	}

	:global(.dark) .filter-range {
		background: #374151;
	}

	.filter-range::-webkit-slider-thumb {
		appearance: none;
		width: 1rem;
		height: 1rem;
		border-radius: 9999px;
		border: 2px solid white;
		background: #4f46e5;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
	}

	.filter-range::-moz-range-thumb {
		width: 1rem;
		height: 1rem;
		border-radius: 9999px;
		border: 2px solid white;
		background: #4f46e5;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
	}
</style>
