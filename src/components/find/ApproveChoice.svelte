<script lang="ts">
	import { onMount } from "svelte";
	/**
	 * The form that submits a comparison's chosen model for approval without running a benchmark.
	 * Opened from the model choice on the comparison's results page.
	 */
	import { decisionCandidates, reasonProblem, NO_BENCHMARK_REASON_MIN } from "./decide-without-benchmark";
	import WorkloadPrompt from "../finops/WorkloadPrompt.svelte";
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projectId: string;
		/** The comparison whose model choice is submitted. */
		quickCompare: QuickCompareRecord;
		oncancel: () => void;
		onsubmitted: () => void;
	}

	let { orgId, projectId, quickCompare, oncancel, onsubmitted }: Props = $props();
	const formId = $props.id();

	/** The chosen model of this comparison, when it has one and finished. */
	const candidate = $derived(decisionCandidates([quickCompare]).find((item) => item.winner) ?? null);
	const modelName = $derived(
		[...quickCompare.models, ...(quickCompare.runs ?? []).flatMap((run) => run.models)]
			.find((model) => model.inferenceId === candidate?.inferenceId)?.displayName ?? "",
	);

	let reason = $state("");
	let reasonField = $state<HTMLTextAreaElement | null>(null);
	onMount(() => reasonField?.focus());
	let overrideReason = $state("");
	let guardrailWarnings = $state<string[] | null>(null);
	let busy = $state(false);
	let estimate = $state<WorkloadPrompt>();
	let error = $state<string | null>(null);


	async function submit() {
		const problem = reasonProblem(reason);
		if (!candidate) {
			error = "Choose a model for this comparison first.";
			return;
		}
		if (problem) {
			error = problem;
			return;
		}
		busy = true;
		error = null;
		try {
			if (estimate && !(await estimate.settle())) return;
			const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/decision-without-benchmark`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					quickCompareId: candidate.quickCompareId,
					inferenceId: candidate.inferenceId,
					reason: reason.trim(),
					...(guardrailWarnings ? { guardrailOverrideReason: overrideReason.trim() } : {}),
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				code?: string;
				warnings?: Array<{ message?: string }>;
			};
			if (res.status === 409 && data.code === "COST_GUARDRAIL_WARNING") {
				guardrailWarnings = (data.warnings ?? []).map((warning) => warning.message ?? "Over the cost guardrail.");
				error = "This model is over a cost guardrail. Say why you are overriding it to submit anyway.";
				return;
			}
			if (!res.ok) throw new Error(data.error ?? "Could not submit the decision");
			reason = "";
			overrideReason = "";
			guardrailWarnings = null;
			onsubmitted();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not submit the decision";
		} finally {
			busy = false;
		}
	}
</script>

<section class="card space-y-4 p-4" aria-labelledby="{formId}-title">
	<h3 id="{formId}-title" class="card-title">Submit for approval without a benchmark</h3>
	<p class="wrap-anywhere text-sm text-ink-muted">{modelName}{quickCompare.choice ? ` · ${quickCompare.choice.name}` : ""}</p>
	<div>
		<label class="form-label" for="{formId}-reason">Why no benchmark?</label>
		<p class="text-xs text-ink-subtle">
			Approvers see this in place of results. For example: a low-risk internal tool, or a deadline before a dataset exists. At least {NO_BENCHMARK_REASON_MIN} characters.
		</p>
		<textarea id="{formId}-reason" class="form-input mt-1 w-full" rows="3" bind:this={reasonField} bind:value={reason} disabled={busy}></textarea>
	</div>
	<WorkloadPrompt bind:this={estimate} {orgId} {projectId} why="Without an estimate, the decision has no monthly cost and a cost limit can't be checked." />
	{#if guardrailWarnings}
		<div>
			<ul class="mb-2 list-disc pl-5 text-sm text-amber-800 dark:text-amber-200">
				{#each guardrailWarnings as warning (warning)}<li>{warning}</li>{/each}
			</ul>
			<label class="form-label" for="{formId}-override">Why override the cost guardrail?</label>
			<textarea id="{formId}-override" class="form-input mt-1 w-full" rows="2" bind:value={overrideReason} disabled={busy}></textarea>
		</div>
	{/if}
	{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
	<div class="flex gap-2">
		<button aria-busy={busy}
			type="button"
			class="btn btn--primary text-sm"
			disabled={busy || (guardrailWarnings !== null && !overrideReason.trim())}
			onclick={submit}
		>
			{busy ? "Submitting…" : "Submit for approval"}
		</button>
		<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={oncancel}>Cancel</button>
	</div>
</section>
