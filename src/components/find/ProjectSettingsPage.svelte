<script lang="ts">
	import ProjectDangerZone from "./ProjectDangerZone.svelte";
	import ProjectOwnerSection from "./ProjectOwnerSection.svelte";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import PassMarkForm from "../governance/PassMarkForm.svelte";
	import WorkloadProfileEditor from "../finops/WorkloadProfileEditor.svelte";
	import SectionNav from "../ui/SectionNav.svelte";
	import SettingsSection from "../ui/SettingsSection.svelte";
	import {
		fetchProject,
		updateProject,
		setProjectStatus,
	} from "../../lib/find/project-api";
	import type { Project } from "../../lib/find";
	import type { ProjectHeading } from "../../lib/find/project-page-guard";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		projectId: string;
		initialCounts: ProjectTabCounts;
		heading: ProjectHeading;
		activeTeamId?: string;
		activeTeamName?: string;
		canUpdate?: boolean;
		/** May open the Teams page. */
		canViewTeams?: boolean;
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
		initialCounts,
		heading,
		activeTeamId,
		activeTeamName,
		canUpdate = false,
		canViewTeams = false,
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

	// Each section keeps its own edits; leaving the page with any of them asks first.
	let workloadDirty = $state(false);
	let passMarkDirty = $state(false);
	let deleted = $state(false);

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
	const unsaved = $derived(!deleted && ((canManage && detailsDirty) || workloadDirty || passMarkDirty));

	const sections = $derived([
		{ id: "general", label: "General", unsaved: canManage && detailsDirty },
		...(planningEnabled ? [{ id: "workload-planning", label: "Workload planning", unsaved: workloadDirty }] : []),
		...(showBenchmarks ? [{ id: "pass-mark", label: "Pass mark", unsaved: passMarkDirty }] : []),
		{ id: "owner", label: "Owner and team" },
		...(canManage ? [{ id: "danger-zone", label: "Danger zone" }] : []),
	]);

	function resetDetails() {
		if (!project) return;
		name = project.name;
		description = project.description ?? "";
		detailsError = null;
	}

	/** Saving returns the bare record; keep the names the page loaded with it. */
	function keepNames(next: Project): Project {
		if (!project) return next;
		return { ...next, creator: next.creator ?? project.creator, owner: next.owner ?? project.owner, teamName: next.teamName ?? project.teamName };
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
		if (!project) return;
		// Renamed in the page header: follow it, unless a different name is being typed here.
		if (name.trim() === project.name) name = next;
		project = { ...project, name: next };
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
			project = keepNames(updated);
			name = updated.name;
			description = updated.description ?? "";
			detailsSaved = true;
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
			project = keepNames(updated);
		} catch (err) {
			statusError = err instanceof Error ? err.message : "Failed to update status";
		} finally {
			savingStatus = false;
		}
	}

	const audience = $derived.by(() => {
		if (!project) return "";
		if (project.visibility === "private") return "Only the owner can see this project.";
		if (project.visibility === "org") return "Listed for the whole organization.";
		return project.teamName ? `Listed for the ${project.teamName} team.` : "Listed for its team.";
	});
</script>

<svelte:window onbeforeunload={(event) => { if (unsaved) event.preventDefault(); }} />

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name ?? heading.name}
	projectDescription={project ? project.description : heading.description}
	breadcrumbLabel="Settings"
	chrome="overview"
	{onProjectNameChange}
>
	<ProjectTabs {projectId} {initialCounts} current="settings" {showQuickCompare} {showBenchmarks} />
	{#if loading}
		<p class="text-sm text-ink-subtle">Loading project…</p>
	{:else if loadError}
		<div class="notice notice--danger" role="alert">{loadError}</div>
	{:else if project}
		<ProjectTabPanel>
		<div class="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start lg:gap-8">
			<SectionNav items={sections} class="mb-4 lg:mb-0" />
			<div class="min-w-0 max-w-5xl space-y-6">
				{#if isArchived}
					<div class="notice notice--warning flex flex-wrap items-center justify-between gap-3 text-sm" role="status">
						<p>This project is archived. It is hidden from the active lists and its scheduled checks are paused.</p>
						{#if canManage}
							<button type="button" class="btn btn--secondary btn--sm" aria-busy={savingStatus} disabled={savingStatus} onclick={toggleArchive}>Restore project</button>
						{/if}
					</div>
				{/if}
				<SettingsSection id="general" title="General" description={canManage ? "The project's name and what it is for." : "The project's name and what it is for. Only the owner or an organization admin can change them."}>
					<form class="space-y-4" onsubmit={saveDetails}>
						<div>
							<label for="ws-name" class="form-label mb-1 block">Name</label>
							<input id="ws-name" type="text" class="form-input w-full text-sm" bind:value={name} oninput={() => (detailsSaved = false)} maxlength={120} disabled={savingDetails || !canManage} />
						</div>
						<div>
							<label for="ws-description" class="form-label mb-1 block">Description</label>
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

				{#if planningEnabled}<WorkloadProfileEditor {orgId} {projectId} readOnly={!canUpdate} bind:dirty={workloadDirty} />{/if}

				{#if showBenchmarks}
					<SettingsSection id="pass-mark" title="Pass mark" description="In a dataset test, an answer passes when none of its scores is under this. It decides the cost per passed case and which scores are marked low, in finished tests too.">
						<PassMarkForm {orgId} {projectId} bind:dirty={passMarkDirty} />
					</SettingsSection>
				{/if}

				<SettingsSection id="owner" title="Owner and team" description="Decisions, drift alerts and approval requests go to the owner. Members come from the owning team.">
					<ProjectOwnerSection
						{orgId}
						{projectId}
						{currentUserId}
						keepsControl={canAdminister}
						ontransferred={(ownerId) => { if (project) project = { ...project, ownerId, owner: undefined }; }}
					/>
					<div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
						<div class="min-w-0 text-sm text-ink-muted">
							<p><span class="text-ink">{audience}</span></p>
							{#if project.teamId}
								<p class="mt-0.5">Members are managed through its team{#if project.teamName}, <span class="font-medium text-ink">{project.teamName}</span>{/if}.</p>
							{/if}
						</div>
						{#if canViewTeams && project.teamId}<a href="/app/teams" class="btn btn--secondary text-sm">Open Teams</a>{/if}
					</div>
				</SettingsSection>

				{#if canManage}
					<ProjectDangerZone {orgId} {project} {savingStatus} {statusError} onarchive={toggleArchive} ondeleted={() => (deleted = true)} />
				{/if}
			</div>
		</div>
		</ProjectTabPanel>
	{/if}
</FindModelsProjectLayout>
