<script lang="ts">
	import { formatProjectRelativeTime } from "../../lib/find/project-home";
	import { dismissable } from "../../lib/dismissable";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import { runStatusBadge, type BadgeTone } from "../../lib/quick-compare-page";
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	/** The comparison's summary: what it is, where it stands, and the page-level actions. */
	interface Props {
		trial: QuickCompareRecord;
		title: string;
		runNumber: number;
		/** Ways to reuse this comparison, listed first in the ⋯ menu. */
		actions: { label: string; onclick: () => void }[];
		canManage: boolean;
		canEdit: boolean;
		busy: boolean;
		onCancel: () => void;
		onEdit: () => void;
		onArchive: () => void;
		onDelete: () => void;
	}

	let {
		trial,
		title,
		runNumber,
		actions,
		canManage,
		canEdit,
		busy,
		onCancel,
		onEdit,
		onArchive,
		onDelete,
	}: Props = $props();

	const TONE_CLASS: Record<BadgeTone, string> = {
		success: "badge--success",
		info: "badge--info",
		warning: "badge--warning",
		danger: "badge--danger",
		neutral: "badge--neutral",
	};

	const status = $derived(runStatusBadge(trial.status));
	const running = $derived(trial.status === "queued" || trial.status === "running");
	const when = $derived(trial.completedAt ?? trial.updatedAt ?? trial.createdAt);
	const modelCount = $derived(trial.models.length);
	const meta = $derived(
		[
			scenarioLabel(trial.scenarioId),
			`${modelCount} ${modelCount === 1 ? "model" : "models"}`,
			`Prompt run ${runNumber}`,
			when ? formatProjectRelativeTime(when) : "",
		].filter(Boolean),
	);

	function closeMenu(event: Event) {
		(event.currentTarget as HTMLElement).closest("details")?.removeAttribute("open");
	}
</script>

<header class="mb-5">
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
				<h1 class="page-title min-w-0 max-w-3xl wrap-anywhere">
					{title}
				</h1>
				<span class="badge {TONE_CLASS[status.tone]} gap-1.5">
					{#if running}<span class="size-1.5 animate-pulse rounded-full bg-current" aria-hidden="true"></span>{/if}
					{status.label}
				</span>
				{#if trial.runner === "mock"}
					<span class="badge border border-dashed border-line text-ink-muted" title="Sample output: no provider was called, so no credits were used.">Mock run</span>
				{/if}
				{#if trial.archivedAt}
					<span class="badge badge--neutral">Archived</span>
				{/if}
			</div>
			<p class="page-meta">{meta.join(" · ")}</p>
		</div>

		{#if canManage || actions.length > 0}
			<div class="flex shrink-0 items-center gap-2">
				{#if canManage && running}
					<button type="button" class="btn btn--secondary btn--sm" onclick={onCancel} disabled={busy}>Cancel run</button>
				{/if}
				{#if canManage && canEdit}
					<button type="button" class="btn btn--secondary btn--sm hidden sm:inline-flex" disabled={busy} onclick={onEdit}>Edit and rerun</button>
				{/if}
				<details class="relative" use:dismissable>
					<summary class="btn btn--ghost btn--icon cursor-pointer list-none" aria-label="More actions">
						<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
						</svg>
					</summary>
					<div class="menu-panel absolute end-0 mt-1 w-56">
						{#if canManage && canEdit}
							<button type="button" class="menu-item sm:hidden" disabled={busy} onclick={(event) => { closeMenu(event); onEdit(); }}>Edit and rerun</button>
						{/if}
						{#each actions as action (action.label)}
							<button type="button" class="menu-item" disabled={busy} onclick={(event) => { closeMenu(event); action.onclick(); }}>{action.label}</button>
						{/each}
						{#if canManage}
							{#if actions.length > 0}<div class="menu-divider"></div>{/if}
							<button type="button" class="menu-item" onclick={(event) => { closeMenu(event); onArchive(); }} disabled={busy}>
								{trial.archivedAt ? "Restore" : "Archive"}
							</button>
							<button type="button" class="menu-item menu-item--danger" onclick={(event) => { closeMenu(event); onDelete(); }} disabled={busy}>Delete</button>
						{/if}
					</div>
				</details>
			</div>
		{/if}
	</div>
</header>
