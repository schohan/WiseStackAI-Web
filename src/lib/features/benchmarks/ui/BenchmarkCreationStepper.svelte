<script lang="ts">
	import {
		BENCHMARK_CREATION_STEPS,
		type BenchmarkCreationStepId,
	} from "./benchmark-creation-steps";

	interface StepAccess {
		selectable: boolean;
		unlocked: boolean;
		reason: string | null;
	}

	interface Props {
		currentStep: BenchmarkCreationStepId;
		/** Same order as BENCHMARK_CREATION_STEPS. */
		access: StepAccess[];
		busy?: boolean;
		onselect: (step: BenchmarkCreationStepId) => void;
	}

	let { currentStep, access, busy = false, onselect }: Props = $props();
	const currentIndex = $derived(BENCHMARK_CREATION_STEPS.findIndex((step) => step.id === currentStep));

</script>

<nav aria-label="New benchmark progress" class="mb-6 sm:mb-8" aria-busy={busy}>
	<!-- Phones: a progress bar only (the step heading below names the step); Back and the footer button move between steps. -->
	<div class="sm:hidden">
		<p class="sr-only">Step {currentIndex + 1} of {BENCHMARK_CREATION_STEPS.length}</p>
		<div class="meter" aria-hidden="true">
			<div class="meter-fill" style="width: {((currentIndex + 1) / BENCHMARK_CREATION_STEPS.length) * 100}%"></div>
		</div>
	</div>
	<ol class="hidden sm:flex sm:flex-row sm:items-center">
		{#each BENCHMARK_CREATION_STEPS as step, index (step.id)}
			{@const gate = access[index]}
			{@const isActive = step.id === currentStep}
			{@const isComplete =
				!isActive && index < BENCHMARK_CREATION_STEPS.length - 1 && !!access[index + 1]?.unlocked}
			{@const canJump = !isActive && !busy && !!gate?.selectable}
			{@const locked = !isActive && !gate?.selectable}
			<li class="flex min-w-0 items-center {index < BENCHMARK_CREATION_STEPS.length - 1 ? 'sm:flex-1' : ''}">
				<button
					type="button"
					class="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors
						focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600
						{canJump ? 'hover:bg-surface-muted cursor-pointer' : ''}
						{isActive ? 'cursor-default' : ''}
						{locked ? 'cursor-not-allowed' : ''}"
					aria-current={isActive ? "step" : undefined}
					aria-disabled={locked ? true : undefined}
					title={canJump ? `Go to ${step.label}` : locked ? (gate?.reason ?? undefined) : undefined}
					onclick={() => {
						if (canJump) onselect(step.id);
					}}
				>
					<span
						class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold
							{isActive
							? 'bg-brand-600 text-white'
							: isComplete
								? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
								: locked
									? 'bg-surface-muted text-ink-subtle'
									: 'bg-surface-muted text-ink-muted'}"
						aria-hidden="true"
					>
						{isComplete ? "✓" : index + 1}
					</span>
					<span class="min-w-0">
						<span
							class="block truncate text-xs font-semibold
								{isActive
								? 'text-brand-700 dark:text-brand-300'
								: locked
									? 'text-ink-subtle'
									: 'text-ink-muted'}"
						>
							{step.label}
						</span>
						{#if locked && gate?.reason}
							<span class="sr-only">. {gate.reason}</span>
						{/if}
					</span>
				</button>
				{#if index < BENCHMARK_CREATION_STEPS.length - 1}
					<span
						class="mx-1 hidden h-px min-w-4 flex-1 sm:block
							{access[index + 1]?.unlocked ? 'bg-brand-600' : 'bg-line'}"
						aria-hidden="true"
					></span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
