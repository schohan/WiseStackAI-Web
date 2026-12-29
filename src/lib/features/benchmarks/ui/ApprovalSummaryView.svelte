<script lang="ts">
	/** What an approver decides on, in one look: must-haves, evidence, cost and risks. */
	import type { ApprovalSummary } from "../../../approval-evidence";

	interface Props {
		summary: ApprovalSummary;
	}

	let { summary }: Props = $props();

	const CHECK = {
		met: { label: "Met", tone: "badge--success" },
		over: { label: "Over", tone: "badge--danger" },
		unknown: { label: "Not measured", tone: "badge--warning" },
	};
</script>

<dl class="grid gap-x-6 gap-y-4 rounded-card border border-line bg-surface p-4 text-sm sm:grid-cols-2">
	<div class="min-w-0">
		<dt class="font-medium text-ink">Must-haves</dt>
		<dd class="mt-1 space-y-1 text-ink-muted">
			{#each summary.mustHaves.checks as check (check.id)}
				<p><span class="badge {CHECK[check.state].tone}">{CHECK[check.state].label}</span> {check.text}</p>
			{:else}
				<p>None were set.</p>
			{/each}
		</dd>
	</div>
	<div class="min-w-0">
		<dt class="font-medium text-ink">Evidence {#if summary.evidence.limited}<span class="badge badge--warning">Limited</span>{/if}</dt>
		<dd class="mt-1 space-y-1 text-ink-muted">{#each summary.evidence.lines as line (line)}<p>{line}</p>{/each}</dd>
	</div>
	<div class="min-w-0">
		<dt class="font-medium text-ink">Cost</dt>
		<dd class="mt-1 space-y-1 text-ink-muted">
			{#each summary.cost as line (line)}<p>{line}</p>{:else}<p>Not known.</p>{/each}
			{#if summary.switching}<p>Against the current model, <span class="text-ink">{summary.switching.from}</span>: {summary.switching.text}.</p>{/if}
		</dd>
	</div>
	<div class="min-w-0">
		<dt class="font-medium text-ink">Risks</dt>
		<dd class="mt-1 text-ink-muted">
			{#if summary.risks.length > 0}
				<ul class="list-disc space-y-1 pl-4">{#each summary.risks as risk (risk)}<li class="wrap-anywhere">{risk}</li>{/each}</ul>
			{:else}
				<p>None found in these results.</p>
			{/if}
		</dd>
	</div>
</dl>
