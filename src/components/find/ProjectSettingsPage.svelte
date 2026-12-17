<script lang="ts">
	import ProjectOwnerSection from "./ProjectOwnerSection.svelte";
	import ProjectComplianceSection from "./ProjectComplianceSection.svelte";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import WorkloadProfileEditor from "../finops/WorkloadProfileEditor.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import {
		fetchProject,
		updateProject,
		setProjectStatus,
		deleteProject,
	} from "../../lib/find/project-api";
	import type { Project } from "../../lib/find";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canUpdate?: boolean;
		/** Organization admin or superadmin. The project owner is allowed as well. */
		canAdminister?: boolean;
		currentUserId?: string;
		planningEnabled?: boolean;
		showQuickCompare?: boolean;
		showBenchmarks?: boolean;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		canUpdate = false,
		canAdminister = false,
		currentUserId = "",
		planningEnabled = false,
		showQuickCompare = false,
		showBenchmarks = false,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	// Rename / description
	let name = $state("");
	let description = $state("");
	let savingDetails = $state(false);
	let detailsError = $state<string | null>(null);
	let detailsSaved = $state(false);

	// Archive
	let savingStatus = $state(false);
	let statusError = $state<string | null>(null);

	// Delete
	let deleteConfirm = $state("");
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	const isArchived = $derived(project?.status === "archived");
	const detailsDirty = $derived(
		project !== null &&
			(name.trim() !== project.name ||
				description.trim() !== (project.description ?? "")),
	);
	const canManage = $derived(
		canAdminister ||
			(project !== null && currentUserId !== "" && project.ownerId === currentUserId),
	);
	const canDelete = $derived(
		canManage && project !== null && deleteConfirm.trim() === project.name,
	);

	function keepCreator(next: Project): Project {
		if (next.creator || !project?.creator) return next;
		return { ...next, creator: project.creator };
	}

	async function load() {
		loading = true;
		loadError = null;
		try {
			const { project: ws } = await fetchProject(orgId, projectId);
			project = ws;
			name = ws.name;
			description = ws.description ?? "";
		} catch (err) {
			loadError = err instanceof Error ? err.message : "Failed to load project";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});

	function onProjectNameChange(next: string) {
		if (project) project = { ...project, name: next };
	}

	async function saveDetails(event: Event) {
		event.preventDefault();
		if (!project || !canManage || !detailsDirty) return;
		const trimmed = name.trim();
		if (!trimmed) {
			detailsError = "Name is required";
			return;
		}
		savingDetails = true;
		detailsError = null;
		detailsSaved = false;
		try {
			const updated = await updateProject(orgId, projectId, {
				name: trimmed,
				description: description.trim(),
			});
			project = keepCreator(updated);
			name = updated.name;
			description = updated.description ?? "";
			detailsSaved = true;
			onProjectNameChange(updated.name);
		} catch (err) {
			detailsError = err instanceof Error ? err.message : "Failed to save changes";
		} finally {
			savingDetails = false;
		}
	}

	async function toggleArchive() {
		if (!project || !canManage) return;
		savingStatus = true;
		statusError = null;
		try {
			const next = isArchived ? "active" : "archived";
			const updated = await setProjectStatus(orgId, projectId, next);
			project = keepCreator(updated);
		} catch (err) {
			statusError = err instanceof Error ? err.message : "Failed to update status";
		} finally {
			savingStatus = false;
		}
	}

	async function confirmDelete() {
		if (!project || !canManage || !canDelete) return;
		deleting = true;
		deleteError = null;
		try {
			await deleteProject(orgId, projectId);
			window.location.href = FIND_ROUTES.hub;
		} catch (err) {
			deleteError = err instanceof Error ? err.message : "Failed to delete project";
			deleting = false;
		}
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	projectDescription={project?.description}
	chrome="overview"
	{onProjectNameChange}
>
	<ProjectTabs {orgId} {projectId} current="settings" {showQuickCompare} {showBenchmarks} />
	{#if loading}
		<p class="text-sm text-slate-500">Loading project…</p>
	{:else if loadError}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{loadError}</div>
	{:else if project}
		<ProjectTabPanel>
		<div class="grid gap-6 lg:grid-cols-2">
			{#if planningEnabled}<WorkloadProfileEditor {orgId} {projectId} readOnly={!canUpdate} />{/if}
			<!-- Details -->
			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Project details</h2>
				{#if canManage}
					<p class="text-sm text-slate-500 dark:text-slate-400 {project.creator?.email ? 'mb-1' : 'mb-4'}">
						Update the name and description for this project.
					</p>
				{/if}
				{#if project.creator?.email}
					<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
						Created by {project.creator.email}.
					</p>
				{/if}
				<form class="space-y-4" onsubmit={saveDetails}>
					<div>
						<label for="ws-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
							Name
						</label>
						<input
							id="ws-name"
							type="text"
							class="form-input w-full text-sm"
							bind:value={name}
							maxlength={120}
							disabled={savingDetails || !canManage}
						/>
					</div>
					<div>
						<label for="ws-description" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
							Description
						</label>
						<textarea
							id="ws-description"
							class="form-input w-full text-sm min-h-20 resize-y"
							bind:value={description}
							maxlength={500}
							placeholder="Add a short description"
							disabled={savingDetails || !canManage}
						></textarea>
					</div>
					{#if detailsError}
						<p class="text-sm text-danger" role="alert">{detailsError}</p>
					{:else if detailsSaved}
						<p class="text-sm text-emerald-600 dark:text-emerald-400">Changes saved.</p>
					{/if}
					{#if canManage}
						<div class="flex justify-end">
							<button aria-busy={savingDetails}
								type="submit"
								class="btn btn--primary text-sm"
								disabled={savingDetails || !detailsDirty || !name.trim()}
							>
								{savingDetails ? "Saving…" : "Save changes"}
							</button>
						</div>
					{/if}
				</form>
			</section>

			<ProjectComplianceSection
				{orgId}
				{projectId}
				compliance={project.compliance}
				{canManage}
				onsaved={(updated) => (project = keepCreator(updated))}
			/>

			<ProjectOwnerSection {orgId} {projectId} {currentUserId} />

			<!-- Team / members -->
			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Team settings</h2>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					Project members are managed through the owning team
					{#if activeTeamName}
						(<span class="font-medium text-slate-700 dark:text-slate-300">{activeTeamName}</span>){/if}.
				</p>
				<a href="/app/teams" class="btn btn--secondary text-sm">Manage team &amp; members</a>
			</section>

			{#if canManage}
			<!-- Archive -->
			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">
					{isArchived ? "Restore project" : "Archive project"}
				</h2>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					{#if isArchived}
						This project is archived and hidden from the active project lists. Restore it to make it active again.
					{:else}
						Archiving hides this project from the active lists without deleting any data. You can restore it later.
					{/if}
				</p>
				{#if statusError}
					<p class="text-sm text-danger mb-3" role="alert">{statusError}</p>
				{/if}
				<button aria-busy={savingStatus}
					type="button"
					class="btn btn--secondary text-sm"
					disabled={savingStatus}
					onclick={toggleArchive}
				>
					{#if savingStatus}
						Working…
					{:else if isArchived}
						Restore project
					{:else}
						Archive project
					{/if}
				</button>
			</section>

			<!-- Danger zone -->
			<section class="card p-5 border border-red-200 dark:border-red-900/50 lg:col-span-2">
				<h2 class="text-base font-semibold text-red-700 dark:text-red-400 mb-1">Delete project</h2>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					Permanently delete this project and its model selection. This cannot be undone.
					Projects with running benchmarks or active monitoring cannot be deleted.
				</p>
				<label for="ws-delete-confirm" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
					Type <span class="font-semibold">{project.name}</span> to confirm
				</label>
				<input
					id="ws-delete-confirm"
					type="text"
					class="form-input w-full text-sm mb-3"
					bind:value={deleteConfirm}
					autocomplete="off"
					disabled={deleting}
				/>
				{#if deleteError}
					<p class="text-sm text-danger mb-3" role="alert">{deleteError}</p>
				{/if}
				<button aria-busy={deleting}
					type="button"
					class="btn btn--danger text-sm"
					disabled={!canDelete || deleting}
					onclick={confirmDelete}
				>
					{deleting ? "Deleting…" : "Delete project"}
				</button>
			</section>
			{/if}
		</div>
		</ProjectTabPanel>
	{/if}
</FindModelsProjectLayout>
