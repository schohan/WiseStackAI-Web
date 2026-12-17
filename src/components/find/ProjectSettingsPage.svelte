<script lang="ts">
	import ProjectOwnerSection from "./ProjectOwnerSection.svelte";
	import ProjectComplianceSection from "./ProjectComplianceSection.svelte";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import WorkloadProfileEditor from "../finops/WorkloadProfileEditor.svelte";
	import SectionNav from "../ui/SectionNav.svelte";
	import SettingsSection from "../ui/SettingsSection.svelte";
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

	// Delete: the typed confirmation shows only after "Delete project…".
	let deleteOpen = $state(false);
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

	const sections = $derived([
		{ id: "general", label: "General" },
		{ id: "compliance", label: "Compliance" },
		...(planningEnabled ? [{ id: "workload-planning", label: "Workload planning" }] : []),
		{ id: "owner", label: "Owner and team" },
		...(canManage ? [{ id: "danger-zone", label: "Danger zone" }] : []),
	]);

	function resetDetails() {
		if (!project) return;
		name = project.name;
		description = project.description ?? "";
		detailsError = null;
	}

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
		<p class="text-sm text-ink-subtle">Loading project…</p>
	{:else if loadError}
		<div class="notice notice--danger" role="alert">{loadError}</div>
	{:else if project}
		<ProjectTabPanel>
		<div class="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start lg:gap-8">
			<SectionNav items={sections} class="mb-4 lg:mb-0" />
			<div class="min-w-0 max-w-5xl space-y-6">
				<SettingsSection id="general" title="General" description={canManage ? "The project's name and what it is for." : "The project's name and what it is for. Only the owner or an organization admin can change them."}>
					<form class="space-y-4" onsubmit={saveDetails}>
						<div>
							<label for="ws-name" class="mb-1 block text-sm font-medium text-ink">Name</label>
							<input id="ws-name" type="text" class="form-input w-full text-sm" bind:value={name} oninput={() => (detailsSaved = false)} maxlength={120} disabled={savingDetails || !canManage} />
						</div>
						<div>
							<label for="ws-description" class="mb-1 block text-sm font-medium text-ink">Description</label>
							<textarea id="ws-description" class="form-input min-h-20 w-full resize-y text-sm" bind:value={description} oninput={() => (detailsSaved = false)} maxlength={500} placeholder="Add a short description" disabled={savingDetails || !canManage}></textarea>
						</div>
						{#if project.creator?.email}
							<p class="text-xs text-ink-subtle">Created by {project.creator.email}.</p>
						{/if}
						{#if canManage}
							<div class="flex flex-wrap items-center justify-end gap-2">
								{#if detailsError}
									<p class="mr-auto text-sm text-danger" role="alert">{detailsError}</p>
								{:else if detailsSaved}
									<p class="mr-auto text-sm text-emerald-700 dark:text-emerald-400" role="status">Changes saved.</p>
								{/if}
								{#if detailsDirty}
									<button type="button" class="btn btn--ghost text-sm" disabled={savingDetails} onclick={resetDetails}>Cancel</button>
								{/if}
								<button aria-busy={savingDetails} type="submit" class="btn btn--primary text-sm" disabled={savingDetails || !detailsDirty || !name.trim()}>
									{savingDetails ? "Saving…" : "Save changes"}
								</button>
							</div>
						{/if}
					</form>
				</SettingsSection>

				<ProjectComplianceSection
					{orgId}
					{projectId}
					compliance={project.compliance}
					{canManage}
					onsaved={(updated) => (project = keepCreator(updated))}
				/>

				{#if planningEnabled}<WorkloadProfileEditor {orgId} {projectId} readOnly={!canUpdate} />{/if}

				<SettingsSection id="owner" title="Owner and team" description="Decisions, drift alerts and approval requests go to the owner. Members come from the owning team.">
					<ProjectOwnerSection {orgId} {projectId} {currentUserId} />
					<div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
						<p class="text-sm text-ink-muted">
							Members are managed through the owning team{#if activeTeamName}&nbsp;(<span class="font-medium text-ink">{activeTeamName}</span>){/if}.
						</p>
						<a href="/app/teams" class="btn btn--secondary text-sm">Manage team &amp; members</a>
					</div>
				</SettingsSection>

				{#if canManage}
					<SettingsSection id="danger-zone" title="Danger zone" tone="danger" description="These change who can find the project, or remove it.">
						<div class="divide-y divide-line">
							<div class="flex flex-wrap items-start justify-between gap-3 pb-4">
								<div class="min-w-0 flex-1 basis-64">
									<h3 class="text-sm font-semibold text-ink">{isArchived ? "Restore project" : "Archive project"}</h3>
									<p class="mt-0.5 text-sm text-ink-muted">
										{#if isArchived}
											This project is archived and hidden from the active lists. Restore it to make it active again.
										{:else}
											Hides it from the active lists without deleting any data. You can restore it later.
										{/if}
									</p>
									{#if statusError}<p class="mt-1 text-sm text-danger" role="alert">{statusError}</p>{/if}
								</div>
								<button aria-busy={savingStatus} type="button" class="btn btn--secondary text-sm" disabled={savingStatus} onclick={toggleArchive}>
									{#if savingStatus}Working…{:else if isArchived}Restore project{:else}Archive project{/if}
								</button>
							</div>
							<div class="pt-4">
								<div class="flex flex-wrap items-start justify-between gap-3">
									<div class="min-w-0 flex-1 basis-64">
										<h3 class="text-sm font-semibold text-ink">Delete project</h3>
										<p class="mt-0.5 text-sm text-ink-muted">
											Permanently deletes the project and its model selection. This cannot be undone. Projects with running
											benchmarks or active monitoring cannot be deleted.
										</p>
									</div>
									{#if !deleteOpen}
										<button type="button" class="btn btn--danger text-sm" aria-expanded="false" aria-controls="ws-delete-confirm-box" onclick={() => (deleteOpen = true)}>
											Delete project…
										</button>
									{/if}
								</div>
								{#if deleteOpen}
									<div id="ws-delete-confirm-box" class="notice notice--danger mt-3 space-y-3">
										<label for="ws-delete-confirm" class="block text-sm font-medium">
											Type <span class="font-semibold">{project.name}</span> to confirm
										</label>
										<!-- svelte-ignore a11y_autofocus -->
										<input id="ws-delete-confirm" type="text" class="form-input w-full text-sm" bind:value={deleteConfirm} autocomplete="off" disabled={deleting} autofocus />
										{#if deleteError}<p class="text-sm" role="alert">{deleteError}</p>{/if}
										<div class="flex justify-end gap-2">
											<button type="button" class="btn btn--ghost text-sm" disabled={deleting} onclick={() => { deleteOpen = false; deleteConfirm = ""; deleteError = null; }}>Cancel</button>
											<button aria-busy={deleting} type="button" class="btn btn--danger text-sm" disabled={!canDelete || deleting} onclick={confirmDelete}>
												{deleting ? "Deleting…" : "Delete project"}
											</button>
										</div>
									</div>
								{/if}
							</div>
						</div>
					</SettingsSection>
				{/if}
			</div>
		</div>
		</ProjectTabPanel>
	{/if}
</FindModelsProjectLayout>
