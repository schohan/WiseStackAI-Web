<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { pinProjectPrompt } from "../../lib/find/project-api";
	import { getPromptTemplate, listPromptPinnedBy, type PromptPinnedProject } from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		promptId: string;
		/** The prompt's project. Offers pinning this prompt there. */
		projectId: string;
	}

	let { orgId, promptId, projectId }: Props = $props();

	let pinnedBy = $state<PromptPinnedProject[]>([]);
	let currentVersion = $state<number | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);

	const originPin = $derived(pinnedBy.find((project) => project.id === projectId) ?? null);

	async function load() {
		try {
			const [projects, prompt] = await Promise.all([
				listPromptPinnedBy(orgId, promptId),
				getPromptTemplate(orgId, promptId),
			]);
			pinnedBy = projects;
			currentVersion = prompt.version;
		} catch {
			pinnedBy = [];
		} finally {
			loaded = true;
		}
	}

	$effect(() => {
		orgId;
		promptId;
		void load();
	});

	async function pinHere() {
		if (!projectId || currentVersion == null || busy) return;
		busy = true;
		error = null;
		try {
			await pinProjectPrompt(orgId, projectId, { templateId: promptId, version: currentVersion });
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not set the default prompt";
		} finally {
			busy = false;
		}
	}
</script>

{#if loaded}
	<section aria-labelledby="prompt-pins-title" class="card mt-6 p-4">
		<h2 id="prompt-pins-title" class="text-sm font-semibold text-slate-900 dark:text-white">Projects using this as their default</h2>
		{#if pinnedBy.length === 0}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">No project uses this prompt as its default.</p>
		{:else}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
				Saving a text change adds version {(currentVersion ?? 0) + 1}. These projects keep their default version, and
				each benchmark keeps the version it chose, until someone picks the new one.
			</p>
			<ul class="mt-2 space-y-1 text-sm">
				{#each pinnedBy as project (project.id)}
					<li>
						<a href={FIND_ROUTES.projectPrompts(project.id)} class="font-medium text-brand-700 hover:underline dark:text-brand-300">
							{project.name}
						</a>
						<span class="text-slate-500 dark:text-slate-400">· default v{project.version}</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if projectId && currentVersion != null && originPin?.version !== currentVersion}
			<button type="button" class="btn btn--secondary mt-3 text-sm" disabled={busy} onclick={pinHere}>
				{originPin ? `Make v${currentVersion} this project's default` : `Set v${currentVersion} as this project's default`}
			</button>
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
	</section>
{/if}
