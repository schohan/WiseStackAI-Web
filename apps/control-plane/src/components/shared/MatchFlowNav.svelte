<script lang="ts">
	export interface MatchFlowStep {
		id: string;
		label: string;
		detail: string;
	}

	interface Props {
		steps: MatchFlowStep[];
		current: string;
		label?: string;
		onselect: (id: string) => void;
	}

	let { steps, current, label = "Match steps", onselect }: Props = $props();
</script>

<nav aria-label={label}>
	<ol class="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-gray-800">
		{#each steps as step, index (step.id)}
			<li>
				<button
					type="button"
					class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors {current === step.id
						? 'bg-white text-slate-900 shadow-sm dark:bg-gray-900 dark:text-white'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}"
					aria-current={current === step.id ? "step" : undefined}
					title={step.detail}
					onclick={() => onselect(step.id)}
				>
					<span class="mr-1.5 text-xs tabular-nums text-slate-400" aria-hidden="true">{index + 1}</span>
					{step.label}
				</button>
			</li>
		{/each}
	</ol>
</nav>
