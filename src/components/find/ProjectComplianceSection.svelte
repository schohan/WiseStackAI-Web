<script lang="ts">
	import SettingsSection from "../ui/SettingsSection.svelte";
	import { onMount, untrack } from "svelte";
	import { complianceEffect, hasComplianceRequirements, type ComplianceOptions } from "../../lib/find/model-filter";
	import { fetchComplianceOptions, updateProject } from "../../lib/find/project-api";
	import type { Project, ProjectCompliance } from "../../lib/find/types";

	interface Props {
		orgId: string;
		projectId: string;
		compliance: ProjectCompliance | undefined;
		canManage: boolean;
		onsaved: (project: Project) => void;
		/** Edits not saved yet, for the page's leave warning. */
		dirty?: boolean;
	}

	let { orgId, projectId, compliance, canManage, onsaved, dirty = $bindable(false) }: Props = $props();

	const FRAMEWORKS = [
		{ key: "hipaa", label: "HIPAA", hint: "Health data in the US." },
		{ key: "gdpr", label: "GDPR", hint: "Personal data of people in the EU." },
		{ key: "soc2", label: "SOC 2", hint: "Audited security controls." },
	] as const;

	let hipaa = $state(false);
	let gdpr = $state(false);
	let soc2 = $state(false);
	let regionsText = $state("");
	let saving = $state(false);
	let error = $state<string | null>(null);
	let saved = $state(false);

	function reset(next: ProjectCompliance | undefined) {
		hipaa = next?.hipaa === true;
		gdpr = next?.gdpr === true;
		soc2 = next?.soc2 === true;
		regionsText = (next?.dataResidency ?? []).join(", ");
	}

	// Only a change to the saved requirements resets the form: saving another section reloads the
	// project too, and must not drop what is being edited here.
	const savedKey = $derived(JSON.stringify([compliance?.hipaa === true, compliance?.gdpr === true, compliance?.soc2 === true, compliance?.dataResidency ?? []]));
	$effect(() => {
		savedKey;
		untrack(() => reset(compliance));
	});

	let options = $state<ComplianceOptions | null>(null);
	let optionsError = $state<string | null>(null);

	async function loadOptions() {
		optionsError = null;
		try {
			options = await fetchComplianceOptions(orgId, projectId);
		} catch (err) {
			optionsError = err instanceof Error ? err.message : "Could not check how many models meet this";
		}
	}
	onMount(() => void loadOptions());

	const regions = $derived([...new Set(regionsText.split(",").map((region) => region.trim()).filter(Boolean))]);
	const changed = $derived(
		hipaa !== (compliance?.hipaa === true) ||
			gdpr !== (compliance?.gdpr === true) ||
			soc2 !== (compliance?.soc2 === true) ||
			regions.join(",") !== (compliance?.dataResidency ?? []).join(","),
	);
	$effect(() => {
		dirty = changed;
	});

	const required = $derived({ hipaa, gdpr, soc2, dataResidency: regions });
	const asksForAnything = $derived(hasComplianceRequirements(required));
	const outcome = $derived(options ? complianceEffect(options, required) : null);

	function toggleRegion(region: string) {
		saved = false;
		const has = regions.some((entry) => entry.toLowerCase() === region.toLowerCase());
		regionsText = (has ? regions.filter((entry) => entry.toLowerCase() !== region.toLowerCase()) : [...regions, region]).join(", ");
	}

	function frameworkValue(key: (typeof FRAMEWORKS)[number]["key"]): boolean {
		return key === "hipaa" ? hipaa : key === "gdpr" ? gdpr : soc2;
	}

	function setFramework(key: (typeof FRAMEWORKS)[number]["key"], value: boolean) {
		saved = false;
		if (key === "hipaa") hipaa = value;
		else if (key === "gdpr") gdpr = value;
		else soc2 = value;
	}

	async function save(event: Event) {
		event.preventDefault();
		if (!canManage || !changed || saving) return;
		saving = true;
		error = null;
		try {
			const updated = await updateProject(orgId, projectId, {
				compliance: { hipaa, gdpr, soc2, dataResidency: regions },
			});
			saved = true;
			onsaved(updated);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the requirements";
		} finally {
			saving = false;
		}
	}
</script>

<SettingsSection
	id="compliance"
	title="Compliance"
	description="What every model in this project must meet. Other models aren't offered, and a run with one is refused. A model that lists nothing doesn't count as meeting it."
>
	<form class="space-y-4" onsubmit={save}>
		<fieldset class="space-y-2">
			<legend class="sr-only">Required certifications</legend>
			{#each FRAMEWORKS as framework (framework.key)}
				<label class="flex items-start gap-2 text-sm">
					<input
						type="checkbox"
						class="mt-0.5"
						checked={frameworkValue(framework.key)}
						disabled={saving || !canManage}
						onchange={(event) => setFramework(framework.key, event.currentTarget.checked)}
					/>
					<span>
						<span class="font-medium text-ink">{framework.label}</span>
						<span class="block text-xs text-ink-subtle">{framework.hint}</span>
					</span>
				</label>
			{/each}
		</fieldset>
		<div>
			<label for="project-residency" class="form-label mb-1 block">
				Data residency <span class="font-normal text-ink-subtle">(optional)</span>
			</label>
			<input
				id="project-residency"
				type="text"
				class="form-input w-full text-sm"
				placeholder="e.g. EU, US"
				bind:value={regionsText}
				oninput={() => (saved = false)}
				disabled={saving || !canManage}
			/>
			<p class="mt-1 text-xs text-ink-subtle">
				Regions, separated by commas. A model must serve every one.
				{#if options && options.regions.length === 0}No active model lists a region yet, so asking for one leaves no models.{/if}
			</p>
			{#if canManage && options && options.regions.length > 0}
				<div class="chip-row mt-2" role="group" aria-label="Regions models list">
					{#each options.regions as region (region)}
						<button type="button" class="chip" disabled={saving} aria-pressed={regions.some((entry) => entry.toLowerCase() === region.toLowerCase())} onclick={() => toggleRegion(region)}>{region}</button>
					{/each}
				</div>
			{/if}
		</div>
		<div aria-live="polite">
			{#if outcome && asksForAnything}
				<div class="notice {outcome.meeting === 0 || outcome.failing.length > 0 ? 'notice--warning' : 'notice--info'} space-y-2 text-sm">
					<p>
						<span class="font-semibold">{outcome.meeting.toLocaleString()} of {outcome.total.toLocaleString()} active models meet {changed ? "this" : "these requirements"}.</span>
						{#if outcome.meeting === 0}With none, there is nothing to pick and every new run in this project is refused.{/if}
					</p>
					{#if outcome.failing.length > 0}
						<p>{outcome.failing.length === 1 ? "This model in use doesn't" : "These models in use don't"} meet {changed ? "it" : "them"}, so new runs with {outcome.failing.length === 1 ? "it" : "them"} {changed ? "would be" : "are"} refused:</p>
						<ul class="list-disc space-y-1 pl-5">
							{#each outcome.failing.slice(0, 5) as row, index (index)}
								<li class="wrap-anywhere">{row.model} ({row.kind} in {row.name}): no {row.gaps.join(", ")}</li>
							{/each}
							{#if outcome.failing.length > 5}<li>and {outcome.failing.length - 5} more</li>{/if}
						</ul>
					{/if}
				</div>
			{:else if outcome}
				<p class="text-sm text-ink-muted">Nothing is required, so all {outcome.total.toLocaleString()} active models can be used.</p>
			{:else if optionsError}
				<p class="text-sm text-ink-muted">{optionsError}. <button type="button" class="link" onclick={loadOptions}>Retry</button></p>
			{:else}
				<p class="text-sm text-ink-subtle">Checking how many models meet this…</p>
			{/if}
		</div>
		{#if canManage}
			<div class="flex flex-wrap items-center justify-end gap-2">
				{#if error}
					<p class="mr-auto text-sm text-danger" role="alert">{error}</p>
				{:else if saved}
					<p class="mr-auto text-sm text-emerald-700 dark:text-emerald-400" role="status">Requirements saved.</p>
				{/if}
				{#if changed}
					<button type="button" class="btn btn--ghost text-sm" disabled={saving} onclick={() => { reset(compliance); error = null; }}>Cancel</button>
				{/if}
				<button aria-busy={saving} type="submit" class="btn btn--primary text-sm" disabled={saving || !changed}>
					{saving ? "Saving…" : "Save requirements"}
				</button>
			</div>
		{:else}
			<p class="text-xs text-ink-subtle">Only the project owner or an organization admin can change these.</p>
		{/if}
	</form>
</SettingsSection>
