<script lang="ts">
	/**
	 * "Approve this choice": submits a comparison's chosen model for approval without running a
	 * benchmark. Shown under Model choice on the comparison's results page.
	 */
	import { decisionCandidates, reasonProblem, NO_BENCHMARK_REASON_MIN } from "./decide-without-benchmark";
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projectId: string;
		/** The comparison whose model choice is submitted. */
		quickCompare: QuickCompareRecord;
		onsubmitted: () => void;
	}

	let { orgId, projectId, quickCompare, onsubmitted }: Props = $props();
	const formId = $props.id();

	/** The chosen model of this comparison, when it has one and finished. */
	const candidate = $derived(decisionCandidates([quickCompare]).find((item) => item.winner) ?? null);
	const modelName = $derived(
		[...quickCompare.models, ...(quickCompare.runs ?? []).flatMap((run) => run.models)]
			.find((model) => model.inferenceId === candidate?.inferenceId)?.displayName ?? "",
	);

	let open = $state(false);
	let reason = $state("");
	let overrideReason = $state("");
	let guardrailWarnings = $state<string[] | null>(null);
	let busy = $state(false);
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
			open = false;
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

{#if !open}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
		<button type="button" class="btn btn--secondary btn--sm" disabled={!candidate} onclick={() => (open = true)}>
			Approve this choice
		</button>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{candidate
				? "Submit the chosen model for approval without a benchmark. Approvers see your reason in place of results."
				: "Choose a model, then you can submit it for approval."}
		</p>
	</div>
{:else}
	<section class="card space-y-4 p-4" aria-labelledby="{formId}-title">
		<h3 id="{formId}-title" class="text-sm font-semibold text-slate-900 dark:text-white">Approve this choice</h3>
		<p class="wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{modelName}{quickCompare.choice ? ` · ${quickCompare.choice.name}` : ""}</p>
		<div>
			<label class="form-label" for="{formId}-reason">Why no benchmark?</label>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				For example: a low-risk internal tool, or a deadline before a dataset exists. At least {NO_BENCHMARK_REASON_MIN} characters.
			</p>
			<textarea id="{formId}-reason" class="form-input mt-1 w-full" rows="3" bind:value={reason} disabled={busy}></textarea>
		</div>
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
			<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={() => ((open = false), (error = null))}>Cancel</button>
		</div>
	</section>
{/if}
