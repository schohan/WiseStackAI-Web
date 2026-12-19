<script lang="ts">
	/** Archive or restore a project, and delete it once nothing in it is still running. */
	import { onMount } from "svelte";
	import SettingsSection from "../ui/SettingsSection.svelte";
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import { deleteProject, fetchProjectActivity, type ProjectActivityView } from "../../lib/find/project-api";
	import { activitySummary, contentsSummary } from "../../lib/find/project-activity-text";

	interface Props {
		orgId: string;
		project: Project;
		savingStatus: boolean;
		statusError: string | null;
		onarchive: () => void;
		/** Called right before leaving the page for good. */
		ondeleted: () => void;
	}

	let { orgId, project, savingStatus, statusError, onarchive, ondeleted }: Props = $props();

	let facts = $state<ProjectActivityView | null>(null);
	let checking = $state(false);
	let checkError = $state<string | null>(null);
	let deleteOpen = $state(false);
	let typed = $state("");
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	const archived = $derived(project.status === "archived");
	const running = $derived(facts ? activitySummary(facts.activity) : "");
	const lost = $derived(facts ? contentsSummary(facts.contents) : "");
	const blocked = $derived(facts !== null && (running !== "" || facts.activity.activeRuns.length > 0));

	async function check() {
		checking = true;
		checkError = null;
		try {
			facts = await fetchProjectActivity(orgId, project._id);
		} catch (err) {
			facts = null;
			checkError = err instanceof Error ? err.message : "Could not check what is running in this project";
		} finally {
			checking = false;
		}
	}

	onMount(() => void check());

	function openDelete() {
		deleteOpen = true;
		void check();
	}

	function closeDelete() {
		deleteOpen = false;
		typed = "";
		deleteError = null;
	}

	async function remove(event: SubmitEvent) {
		event.preventDefault();
		if (deleting || blocked || typed.trim() !== project.name) return;
		deleting = true;
		deleteError = null;
		try {
			await deleteProject(orgId, project._id);
			ondeleted();
			window.location.href = FIND_ROUTES.hub;
		} catch (err) {
			deleteError = err instanceof Error ? err.message : "Failed to delete project";
			deleting = false;
			void check();
		}
	}
</script>

<SettingsSection id="danger-zone" title="Danger zone" tone="danger" description="These pause the project, or remove it.">
	<div class="divide-y divide-line">
		<div class="flex flex-wrap items-start justify-between gap-3 pb-4">
			<div class="min-w-0 flex-1 basis-64">
				<h3 class="text-sm font-semibold text-ink">{archived ? "Restore project" : "Archive project"}</h3>
				<p class="mt-0.5 text-sm text-ink-muted">
					{#if archived}
						Puts it back in the active lists{running ? ` and starts its watches again: ${running}` : ""}.
					{:else}
						Hides it from the active lists and pauses its scheduled checks{running ? `: ${running}` : ""}. Nothing is deleted, and
						restoring it starts them again.
					{/if}
				</p>
				{#if statusError}<p class="mt-1 text-sm text-danger" role="alert">{statusError}</p>{/if}
			</div>
			<button aria-busy={savingStatus} type="button" class="btn btn--secondary text-sm" disabled={savingStatus} onclick={onarchive}>
				{#if savingStatus}Working…{:else if archived}Restore project{:else}Archive project{/if}
			</button>
		</div>
		<div class="pt-4">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div class="min-w-0 flex-1 basis-64">
					<h3 class="text-sm font-semibold text-ink">Delete project</h3>
					<p class="mt-0.5 text-sm text-ink-muted">Removes the project for everyone. This cannot be undone. Archive it instead if you may need it again.</p>
				</div>
				{#if !deleteOpen}
					<button type="button" class="btn btn--danger text-sm" aria-expanded="false" aria-controls="project-delete" onclick={openDelete}>Delete project…</button>
				{/if}
			</div>
			{#if deleteOpen}
				<div id="project-delete" class="mt-3">
					{#if checking}
						<p class="text-sm text-ink-subtle" role="status">Checking what is running…</p>
					{:else if checkError}
						<div class="notice notice--danger text-sm" role="alert">
							{checkError}
							<button type="button" class="ml-2 font-medium underline" onclick={check}>Retry</button>
						</div>
					{:else if facts && blocked}
						<div class="notice notice--warning space-y-2 text-sm" role="status">
							<p class="font-medium">This project can't be deleted yet:</p>
							<ul class="list-disc space-y-1 pl-5">
								{#if running}
									<li>{running} still on. <a class="font-medium underline" href={FIND_ROUTES.projectWatches(project._id)}>Turn them off on Watches</a></li>
								{/if}
								{#each facts.activity.activeRuns as run, index (index)}
									<li>
										<a class="font-medium underline" href={FIND_ROUTES.projectBenchmarkDetail(project._id, run.benchmarkId)}>{run.name}</a> is still running. Wait for it to finish, or cancel it.
									</li>
								{/each}
							</ul>
						</div>
					{:else if facts}
						<form class="notice notice--danger space-y-3" onsubmit={remove}>
							{#if lost}<p class="text-sm">Nobody will be able to open its {lost} again.</p>{/if}
							<label for="project-delete-name" class="block text-sm font-medium">Type <span class="font-semibold">{project.name}</span> to confirm</label>
							<!-- svelte-ignore a11y_autofocus -->
							<input id="project-delete-name" type="text" class="form-input w-full text-sm" bind:value={typed} autocomplete="off" disabled={deleting} autofocus />
							{#if deleteError}<p class="text-sm" role="alert">{deleteError}</p>{/if}
							<div class="flex justify-end">
								<button aria-busy={deleting} type="submit" class="btn btn--danger text-sm" disabled={deleting || typed.trim() !== project.name}>
									{deleting ? "Deleting…" : "Delete project"}
								</button>
							</div>
						</form>
					{/if}
					<div class="mt-2 flex justify-end">
						<button type="button" class="btn btn--ghost text-sm" disabled={deleting} onclick={closeDelete}>{blocked ? "Close" : "Cancel"}</button>
					</div>
				</div>
			{/if}
		</div>
	</div>
</SettingsSection>
