<script lang="ts">
	/**
	 * What waits on the reader across projects, most urgent first: approvals, changes requested,
	 * answer changes, failed runs, choices to make, new models, drafts. Each links to where it is
	 * done. Used on the dashboard and the Projects page.
	 */
	import type { AttentionItem } from "../../lib/find/project-card";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import type { ProjectSummary } from "../../lib/find/project-summaries";
	import { TONE_BADGE } from "../../lib/find/project-tab-views";

	interface Props {
		summaries: ProjectSummary[];
		/** Shown in place of the panel when nothing waits; nothing is shown without it. */
		emptyText?: string;
	}

	let { summaries, emptyText }: Props = $props();

	const LIMIT = 5;
	let showAll = $state(false);

	const waiting = $derived(
		summaries.filter(({ project, view }) => !isArchivedProject(project) && view.attention.length > 0),
	);
	const items = $derived(
		waiting
			.flatMap(({ project, view }) =>
				view.attention.map((item, rank) => ({ ...item, rank, project, at: Date.parse(view.lastActivityAt) || 0 })),
			)
			.sort((a, b) => a.rank - b.rank || b.at - a.at),
	);
	const shown = $derived(showAll ? items : items.slice(0, LIMIT));

	function key(item: AttentionItem & { project: { _id: string } }) {
		return `${item.project._id}-${item.kind}`;
	}
</script>

{#if items.length > 0}
	<section class="panel panel--accent" aria-labelledby="needs-you-title">
		<p class="eyebrow eyebrow--accent">Needs you</p>
		<h2 id="needs-you-title" class="section-title">
			{items.length} {items.length === 1 ? "thing waits" : "things wait"} across {waiting.length}
			{waiting.length === 1 ? "project" : "projects"}
		</h2>
		<ul class="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
			{#each shown as item (key(item))}
				<li>
					<a href={item.href} class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface-muted">
						<span class="badge {TONE_BADGE[item.tone]}">{item.label}</span>
						<span class="min-w-0 flex-1 wrap-anywhere text-sm font-medium text-ink">{item.project.name}</span>
						<span class="hidden text-xs text-ink-subtle sm:inline" aria-hidden="true">Open →</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if items.length > LIMIT}
			<button type="button" class="link mt-2 text-sm" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
				{showAll ? "Show fewer" : `Show all ${items.length}`}
			</button>
		{/if}
	</section>
{:else if emptyText}
	<p class="panel panel--muted text-sm text-ink-muted">{emptyText}</p>
{/if}
