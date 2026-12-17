<script lang="ts">
	import { formatProjectRelativeTime } from "../../lib/find/project-home";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import { runStatusBadge, type BadgeTone } from "../../lib/quick-compare-page";
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	/** The comparison's summary: what it is, where it stands, and the page-level actions. */
	interface Props {
		trial: QuickCompareRecord;
		title: string;
		runNumber: number;
		/** Leading model in the ranking; shown when names are visible. */
		leaderName?: string | null;
		/** Name of the saved model choice; shown when names are visible. */
		chosenName?: string | null;
		canManage: boolean;
		canEdit: boolean;
		busy: boolean;
		onCancel: () => void;
		onEdit: () => void;
		onArchive: () => void;
		onDelete: () => void;
		onShowResults: () => void;
		onShowDecision: () => void;
	}

	let {
		trial,
		title,
		runNumber,
		leaderName = null,
		chosenName = null,
		canManage,
		canEdit,
		busy,
		onCancel,
		onEdit,
		onArchive,
		onDelete,
		onShowResults,
		onShowDecision,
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
			`Run ${runNumber}`,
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
				<h1 class="min-w-0 max-w-3xl wrap-anywhere text-xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
					{title}
				</h1>
				<span class="badge {TONE_CLASS[status.tone]} gap-1.5">
					{#if running}<span class="size-1.5 animate-pulse rounded-full bg-current" aria-hidden="true"></span>{/if}
					{status.label}
				</span>
				{#if trial.runner === "mock"}
					<span class="badge border border-dashed border-slate-300 text-slate-600 dark:border-gray-600 dark:text-slate-300" title="Sample output: no provider was called, so no credits were used.">Mock run</span>
				{/if}
				{#if trial.archivedAt}
					<span class="badge badge--neutral">Archived</span>
				{/if}
			</div>
			<p class="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{meta.join(" · ")}</p>
		</div>

		{#if canManage}
			<div class="flex shrink-0 items-center gap-2">
				{#if running}
					<button type="button" class="btn btn--secondary btn--sm" onclick={onCancel} disabled={busy}>Cancel run</button>
				{/if}
				{#if canEdit}
					<button type="button" class="btn btn--secondary btn--sm hidden sm:inline-flex" disabled={busy} onclick={onEdit}>Edit and rerun</button>
				{/if}
				<details class="relative">
					<summary class="btn btn--ghost btn--icon cursor-pointer list-none" aria-label="More actions">
						<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
						</svg>
					</summary>
					<div class="absolute end-0 z-30 mt-1 grid w-44 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
						{#if canEdit}
							<button type="button" class="btn btn--ghost btn--sm justify-start sm:hidden" disabled={busy} onclick={(event) => { closeMenu(event); onEdit(); }}>Edit and rerun</button>
						{/if}
						<button type="button" class="btn btn--ghost btn--sm justify-start" onclick={(event) => { closeMenu(event); onArchive(); }} disabled={busy}>
							{trial.archivedAt ? "Restore" : "Archive"}
						</button>
						<button type="button" class="btn btn--ghost btn--sm justify-start text-danger" onclick={(event) => { closeMenu(event); onDelete(); }} disabled={busy}>Delete</button>
					</div>
				</details>
			</div>
		{/if}
	</div>

	{#if leaderName || chosenName}
		<div class="mt-3 flex flex-wrap gap-2">
			{#if chosenName}
				<button type="button" class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/70" onclick={onShowDecision}>
					<svg class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
					<span class="truncate">Chosen: {chosenName}</span>
				</button>
			{/if}
			{#if leaderName}
				<button type="button" class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-900 dark:text-slate-200 dark:hover:bg-gray-800" onclick={onShowResults}>
					<svg class="size-3.5 shrink-0 text-amber-500" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.7 7.1L12 17.3 5.7 21l1.7-7.1L2 9.2l7.1-.6z" /></svg>
					<span class="truncate">Leading: {leaderName}</span>
				</button>
			{/if}
		</div>
	{/if}
</header>
