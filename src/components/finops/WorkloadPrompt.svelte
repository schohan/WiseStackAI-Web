<script lang="ts">
	/**
	 * Asks for a project's expected volume at the moment a cost is needed (a limit, an approval, a
	 * cheaper-model watch). It shows only when the project has no estimate, and never blocks the
	 * action beside it. The full form is in the project's settings (WorkloadProfileEditor).
	 */
	import { onMount } from "svelte";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import { STARTING_WORKLOAD, type NumberSource } from "../../lib/find/workload-defaults";
	import { estimateRequest, fetchWorkloadPlan, needsEstimate, type WorkloadPlan } from "../../lib/find/workload-plan";
	import NumberSourceBadge from "./NumberSourceBadge.svelte";

	interface Props {
		orgId: string;
		projectId: string;
		/** What goes wrong without the estimate, in one sentence. */
		why: string;
		onsaved?: () => void;
	}

	let { orgId, projectId, why, onsaved }: Props = $props();
	const id = $props.id();

	let plan = $state<WorkloadPlan | null>(null);
	let requests = $state<number | null>(null);
	let inputTokens = $state<number | null>(null);
	let outputTokens = $state<number | null>(null);
	let inputSource = $state<NumberSource>("default");
	let outputSource = $state<NumberSource>("default");
	let saving = $state(false);
	let saved = $state(false);
	let error = $state<string | null>(null);
	let fields = $state<HTMLElement | null>(null);

	onMount(async () => {
		const loaded = await fetchWorkloadPlan(orgId, projectId);
		if (!loaded || !needsEstimate(loaded)) return;
		const { profile, measuredTokens } = loaded;
		inputTokens = measuredTokens?.inputTokensPerRequest ?? profile?.scenarios.base.inputTokensPerRequest ?? STARTING_WORKLOAD.inputTokensPerRequest;
		outputTokens = measuredTokens?.outputTokensPerRequest ?? profile?.scenarios.base.outputTokensPerRequest ?? STARTING_WORKLOAD.outputTokensPerRequest;
		inputSource = measuredTokens ? "measured" : (profile?.sources?.inputTokens ?? "default");
		outputSource = measuredTokens ? "measured" : (profile?.sources?.outputTokens ?? "default");
		plan = loaded;
	});

	/**
	 * For the action beside it to call first: saves a number that was typed but not saved. False when
	 * that failed, with the reason shown here.
	 */
	export async function settle(): Promise<boolean> {
		return saved || requests === null ? true : save();
	}

	async function save(): Promise<boolean> {
		const invalid = [...(fields?.querySelectorAll("input") ?? [])].find((input) => !input.reportValidity());
		if (invalid || !plan || saving || requests === null || inputTokens === null || outputTokens === null) return false;
		saving = true;
		error = null;
		try {
			const response = await fetch(`/api/orgs/${orgId}/finops/workload-profiles`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(estimateRequest(projectId, plan, {
					requests,
					inputTokens,
					outputTokens,
					sources: { requests: "estimate", inputTokens: inputSource, outputTokens: outputSource },
				})),
			});
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? "Could not save the estimate");
			saved = true;
			onsaved?.();
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the estimate";
			return false;
		} finally {
			saving = false;
		}
	}

	/** It can sit inside another form, where Enter would send that one. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		void save();
	}
</script>

{#if saved}
	<p class="notice notice--success text-sm" role="status">Estimate saved for this project.</p>
{:else if plan}
	<div class="panel panel--muted space-y-3" role="group" aria-labelledby="{id}-title">
		<div>
			<p id="{id}-title" class="text-sm font-medium text-ink">How many requests do you expect?</p>
			<p class="mt-0.5 text-sm text-ink-muted">{why}{plan.canEdit ? " A rough number is fine." : " Ask someone who can edit this project to add one."}</p>
		</div>
		{#if plan.canEdit}
			<div class="grid gap-3 sm:grid-cols-3" bind:this={fields}>
				<label class="flex flex-col justify-end text-sm">
					<span class="mb-1 block text-ink-muted">Requests a month</span>
					<input class="form-input w-full" type="number" min="1" step="any" required bind:value={requests} {onkeydown} />
				</label>
				<label class="flex flex-col justify-end text-sm">
					<span class="mb-1 block text-ink-muted">Tokens in, each</span>
					<input class="form-input w-full" type="number" min="0" step="any" required bind:value={inputTokens} oninput={() => (inputSource = "estimate")} {onkeydown} />
				</label>
				<label class="flex flex-col justify-end text-sm">
					<span class="mb-1 block text-ink-muted">Tokens out, each</span>
					<input class="form-input w-full" type="number" min="0" step="any" required bind:value={outputTokens} oninput={() => (outputSource = "estimate")} {onkeydown} />
				</label>
			</div>
			<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
				<span>In <NumberSourceBadge source={inputSource} /></span>
				<span>Out <NumberSourceBadge source={outputSource} /></span>
			</p>
			{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
			<div class="flex flex-wrap items-center gap-3">
				<button type="button" class="btn btn--secondary btn--sm" disabled={saving} aria-busy={saving} onclick={save}>{saving ? "Saving…" : "Save estimate"}</button>
				<a class="link text-xs" href="{FIND_ROUTES.projectSettings(projectId)}#workload-planning" target="_blank">Enter real usage in settings<span class="sr-only"> (opens a new tab)</span></a>
			</div>
		{/if}
	</div>
{/if}
