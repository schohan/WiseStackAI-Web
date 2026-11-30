<script lang="ts">
	import type { WorkspaceChecklist } from "../../lib/find/workspace-checklist";

	interface Props {
		checklist: WorkspaceChecklist;
		/** Hide step CTAs (e.g. archived workspace or no create permission). */
		readOnly?: boolean;
	}

	let { checklist, readOnly = false }: Props = $props();

	const complete = $derived(checklist.next === null);
	let expanded = $state(false);
	// Collapse automatically once everything is done; the user can still open it.
	const open = $derived(!complete || expanded);
</script>

<section
	aria-labelledby="next-step-checklist-title"
	class="mb-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900"
>
	<header class="flex items-center justify-between gap-3">
		<div>
			<h2 id="next-step-checklist-title" class="text-sm font-semibold text-slate-900 dark:text-white">
				{complete ? "Workflow complete" : "Next steps"}
			</h2>
			<p class="text-sm text-slate-600 dark:text-slate-300">
				{checklist.completed} of {checklist.total} done
				{#if checklist.next}· Next: {checklist.next.label}{/if}
			</p>
		</div>
		{#if complete}
			<button
				type="button"
				class="text-sm text-brand-700 hover:underline dark:text-brand-300"
				aria-expanded={open}
				onclick={() => (expanded = !expanded)}
			>
				{open ? "Hide steps" : "Show steps"}
			</button>
		{/if}
	</header>

	<div
		class="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800"
		role="progressbar"
		aria-valuemin={0}
		aria-valuemax={checklist.total}
		aria-valuenow={checklist.completed}
		aria-label="Workflow progress"
	>
		<div
			class="h-full rounded-full bg-brand-600"
			style={`width: ${(checklist.completed / checklist.total) * 100}%`}
		></div>
	</div>

	{#if open}
		<ol class="mt-3 space-y-1">
			{#each checklist.steps as step, index (step.id)}
				{@const isNext = checklist.next?.id === step.id}
				<li
					class="flex items-start gap-3 rounded-lg px-2 py-2"
					class:bg-slate-50={isNext}
					class:dark:bg-gray-800={isNext}
					aria-current={isNext ? "step" : undefined}
				>
					<span
						class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold"
						class:border-brand-600={step.done}
						class:bg-brand-600={step.done}
						class:text-white={step.done}
						class:border-slate-300={!step.done}
						class:text-slate-500={!step.done}
						aria-hidden="true"
					>
						{step.done ? "✓" : step.skipped ? "–" : index + 1}
					</span>
					<div class="min-w-0 flex-1">
						<p
							class="text-sm font-medium"
							class:text-slate-500={step.done}
							class:line-through={step.done}
							class:text-slate-900={!step.done}
							class:dark:text-white={!step.done}
						>
							{step.label}
							<span class="sr-only">{step.done ? "(done)" : step.skipped ? "(skipped)" : "(not done)"}</span>
						</p>
						{#if step.skipped}
							<p class="text-sm text-slate-500 dark:text-slate-400">Skipped: the approved model was picked without a benchmark.</p>
						{:else if !step.done}
							<p class="text-sm text-slate-600 dark:text-slate-300">{step.description}</p>
						{/if}
					</div>
					{#if !readOnly && !step.done && step.href && step.ctaLabel}
						<a
							href={step.href}
							class={isNext ? "btn btn--secondary shrink-0 text-sm" : "shrink-0 text-sm text-brand-700 hover:underline dark:text-brand-300"}
						>
							{step.ctaLabel}
						</a>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</section>
