<script lang="ts">
	import { createWorkspace } from "../../lib/find/workspace-api";
	import { FIND_ROUTES } from "../../lib/find";
	import { listBenchmarkScenarios } from "../../lib/find/scenario-api";
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";
	import ScenarioCardGrid from "../scenarios/ScenarioCardGrid.svelte";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		/** Continue to a new benchmark seeded from this collection once the workspace exists. */
		collectionId?: string;
	}

	let { orgId, activeTeamId, activeTeamName, collectionId }: Props = $props();

	let name = $state("");
	let description = $state("");
	let visibility = $state<"private" | "team" | "org">("team");
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let workspaceLimitReached = $state(false);
	let scenarios = $state<BenchmarkScenarioSummary[]>([]);
	let scenariosLoading = $state(true);
	let scenarioId = $state("");
	/** The title the last scenario pick filled in, so a later pick can replace it but never a typed one. */
	let autoTitle = "";

	$effect(() => {
		listBenchmarkScenarios(orgId)
			.then((list) => (scenarios = list))
			.catch(() => (scenarios = []))
			.finally(() => (scenariosLoading = false));
	});

	function selectScenario(scenario: BenchmarkScenarioSummary | null) {
		scenarioId = scenario?.id ?? "";
		const typed = name.trim() !== "" && name !== autoTitle;
		if (typed) return;
		name = scenario?.title ?? "";
		autoTitle = name;
	}

	async function submit() {
		const trimmed = name.trim();
		if (!trimmed) {
			error = "Enter a workspace title.";
			return;
		}

		submitting = true;
		error = null;
		workspaceLimitReached = false;
		try {
			const workspace = await createWorkspace(orgId, {
				teamId: activeTeamId,
				name: trimmed,
				description: description.trim() || undefined,
				visibility,
				scenarioId: scenarioId || undefined,
			});
			window.location.href = collectionId
				? FIND_ROUTES.workspaceBenchmarkNew(workspace._id, { collectionId })
				: FIND_ROUTES.workspace(workspace._id);
		} catch (err) {
			const message = err instanceof Error ? err.message : "Failed to create workspace";
			error = message;
			workspaceLimitReached =
				(err instanceof Error &&
					"code" in err &&
					(err as Error & { code?: string }).code === "WORKSPACE_LIMIT_REACHED") ||
				message.toLowerCase().includes("workspace limit");
			submitting = false;
		}
	}
</script>

<form
	class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6 space-y-5"
	onsubmit={(e) => {
		e.preventDefault();
		submit();
	}}
>
	<div>
		<label for="ws-name" class="block text-sm font-medium text-slate-900 dark:text-white mb-1">
			Title
		</label>
		<input
			id="ws-name"
			type="text"
			class="w-full rounded-lg border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
			placeholder="e.g. Customer support assistant"
			bind:value={name}
			required
			disabled={submitting}
		/>
	</div>

	<div>
		<label
			for="ws-desc"
			class="block text-sm font-medium text-slate-900 dark:text-white mb-1"
		>
			Description
		</label>
		<textarea
			id="ws-desc"
			rows="3"
			class="w-full rounded-lg border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
			placeholder="What is this project for?"
			bind:value={description}
			disabled={submitting}
		></textarea>
	</div>

	<fieldset>
		<legend class="block text-sm font-medium text-slate-900 dark:text-white mb-1">
			Scenario <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
		</legend>
		<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">
			What this workspace tests. Benchmarks here use it to suggest datasets and metrics.
		</p>
		<ScenarioCardGrid
			{scenarios}
			selectedId={scenarioId}
			onselect={selectScenario}
			loading={scenariosLoading}
			disabled={submitting}
			layout="stacked"
		/>
	</fieldset>

	<fieldset>
		<legend class="block text-sm font-medium text-slate-900 dark:text-white mb-2">
			Sharing
		</legend>
		<div class="space-y-2 text-sm">
			<label class="flex items-center gap-2">
				<input type="radio" bind:group={visibility} value="team" disabled={submitting} />
				<span
					>Team{activeTeamName ? ` (${activeTeamName})` : ""} — members of your active team</span
				>
			</label>
			<label class="flex items-center gap-2">
				<input type="radio" bind:group={visibility} value="org" disabled={submitting} />
				<span>Organization — everyone in the org</span>
			</label>
			<label class="flex items-center gap-2">
				<input type="radio" bind:group={visibility} value="private" disabled={submitting} />
				<span>Private — only you</span>
			</label>
		</div>
	</fieldset>

	{#if error}
		<div class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3" role="alert">
			<p class="text-sm text-amber-900 dark:text-amber-100">{error}</p>
			{#if workspaceLimitReached}
				<p class="text-sm text-amber-800/90 dark:text-amber-200/90 mt-2">
					Workspace limits come from your organization plan, not benchmark credits.
					Org admins can review usage and upgrade on the
					<a href="/app/settings/billing" class="font-medium text-brand-600 hover:text-brand-500">
						Billing
					</a>
					page or the
					<a href="/app" class="font-medium text-brand-600 hover:text-brand-500">dashboard</a>.
				</p>
			{/if}
		</div>
	{/if}

	<button
		type="submit"
		class="btn btn--primary"
		disabled={submitting}
	>
		{submitting ? "Creating…" : "Create workspace"}
	</button>

	<p class="text-xs text-slate-500 dark:text-slate-400">
		{collectionId
			? "After you create it, a new benchmark opens with the collection's models."
			: "After you create it, start a Quick Compare or a benchmark from the workspace home."}
	</p>
</form>
