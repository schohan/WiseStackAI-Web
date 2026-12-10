<script lang="ts">
	import { updateProject } from "../../lib/find/project-api";
	import type { Project, ProjectCompliance } from "../../lib/find/types";

	interface Props {
		orgId: string;
		projectId: string;
		compliance: ProjectCompliance | undefined;
		canManage: boolean;
		onsaved: (project: Project) => void;
	}

	let { orgId, projectId, compliance, canManage, onsaved }: Props = $props();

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

	$effect(() => {
		reset(compliance);
	});

	const regions = $derived([...new Set(regionsText.split(",").map((region) => region.trim()).filter(Boolean))]);
	const dirty = $derived(
		hipaa !== (compliance?.hipaa === true) ||
			gdpr !== (compliance?.gdpr === true) ||
			soc2 !== (compliance?.soc2 === true) ||
			regions.join(",") !== (compliance?.dataResidency ?? []).join(","),
	);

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
		if (!canManage || !dirty || saving) return;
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

<section class="card p-5" aria-labelledby="project-compliance-title">
	<h2 id="project-compliance-title" class="text-base font-semibold text-slate-900 dark:text-white mb-1">Compliance</h2>
	<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
		Models in this project must meet these. Benchmarks and Quick Compares only offer models that do, and a run with
		any other model is refused. Models with no listed certification are treated as not meeting it.
	</p>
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
						<span class="font-medium text-slate-900 dark:text-white">{framework.label}</span>
						<span class="block text-xs text-slate-500 dark:text-slate-400">{framework.hint}</span>
					</span>
				</label>
			{/each}
		</fieldset>
		<div>
			<label for="project-residency" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
				Data residency <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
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
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Regions, separated by commas. A model must serve every one.</p>
		</div>
		{#if error}
			<p class="text-sm text-danger" role="alert">{error}</p>
		{:else if saved}
			<p class="text-sm text-emerald-600 dark:text-emerald-400">Requirements saved.</p>
		{/if}
		{#if canManage}
			<div class="flex justify-end gap-2">
				{#if dirty}
					<button type="button" class="btn btn--ghost text-sm" disabled={saving} onclick={() => reset(compliance)}>Cancel</button>
				{/if}
				<button aria-busy={saving} type="submit" class="btn btn--primary text-sm" disabled={saving || !dirty}>
					{saving ? "Saving…" : "Save requirements"}
				</button>
			</div>
		{:else}
			<p class="text-xs text-slate-500 dark:text-slate-400">Only the project owner or an organization admin can change these.</p>
		{/if}
	</form>
</section>
