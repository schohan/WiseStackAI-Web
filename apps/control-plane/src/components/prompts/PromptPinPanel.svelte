<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { pinWorkspacePrompt } from "../../lib/find/workspace-api";
	import { getPromptTemplate, listPromptPinnedBy, type PromptPinnedWorkspace } from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		promptId: string;
		/** Workspace the editor was opened from. Offers pinning this prompt there. */
		originWorkspaceId?: string | null;
	}

	let { orgId, promptId, originWorkspaceId = null }: Props = $props();

	let pinnedBy = $state<PromptPinnedWorkspace[]>([]);
	let currentVersion = $state<number | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);

	const originPin = $derived(pinnedBy.find((workspace) => workspace.id === originWorkspaceId) ?? null);

	async function load() {
		try {
			const [workspaces, prompt] = await Promise.all([
				listPromptPinnedBy(orgId, promptId),
				getPromptTemplate(orgId, promptId),
			]);
			pinnedBy = workspaces;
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
		if (!originWorkspaceId || currentVersion == null || busy) return;
		busy = true;
		error = null;
		try {
			await pinWorkspacePrompt(orgId, originWorkspaceId, { templateId: promptId, version: currentVersion });
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not pin the prompt";
		} finally {
			busy = false;
		}
	}
</script>

{#if loaded}
	<section aria-labelledby="prompt-pins-title" class="card mt-6 p-4">
		<h2 id="prompt-pins-title" class="text-sm font-semibold text-slate-900 dark:text-white">Workspaces using this prompt</h2>
		{#if pinnedBy.length === 0}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">No workspace has pinned this prompt.</p>
		{:else}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
				Saving a text change adds version {(currentVersion ?? 0) + 1}. These workspaces keep their pinned version until
				someone moves the pin.
			</p>
			<ul class="mt-2 space-y-1 text-sm">
				{#each pinnedBy as workspace (workspace.id)}
					<li>
						<a href={FIND_ROUTES.workspacePrompt(workspace.id)} class="font-medium text-brand-700 hover:underline dark:text-brand-300">
							{workspace.name}
						</a>
						<span class="text-slate-500 dark:text-slate-400">· pinned v{workspace.version}</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if originWorkspaceId && currentVersion != null && originPin?.version !== currentVersion}
			<button type="button" class="btn btn--secondary mt-3 text-sm" disabled={busy} onclick={pinHere}>
				{originPin ? `Move this workspace's pin to v${currentVersion}` : `Pin v${currentVersion} to this workspace`}
			</button>
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
	</section>
{/if}
