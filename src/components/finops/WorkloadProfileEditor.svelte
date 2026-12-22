<script lang="ts">
	import { STARTING_WORKLOAD } from "../../lib/find/workload-defaults";
	import SettingsSection from "../ui/SettingsSection.svelte";
	interface Scenario {
		requestsPerPeriod: number;
		requestPeriod: "day" | "month";
		inputTokensPerRequest: number;
		outputTokensPerRequest: number;
		daysPerMonth: number;
	}

	interface Profile {
		scope: "organization" | "team" | "project";
		name: string;
		scenarios: { base: Scenario };
		assumptions?: string[];
	}

	interface Props {
		orgId: string;
		projectId: string;
		readOnly?: boolean;
		/** Edits not saved yet, for the page's leave warning. */
		dirty?: boolean;
	}

	let { orgId, projectId, readOnly = false, dirty = $bindable(false) }: Props = $props();
	let name = $state("Base workload");
	let requestsPerPeriod = $state<number>(STARTING_WORKLOAD.requestsPerPeriod);
	let requestPeriod = $state<"day" | "month">(STARTING_WORKLOAD.requestPeriod);
	let inputTokensPerRequest = $state<number>(STARTING_WORKLOAD.inputTokensPerRequest);
	let outputTokensPerRequest = $state<number>(STARTING_WORKLOAD.outputTokensPerRequest);
	let daysPerMonth = $state<number>(STARTING_WORKLOAD.daysPerMonth);
	const requestsPerMonth = $derived(
		requestPeriod === "day" ? requestsPerPeriod * daysPerMonth : requestsPerPeriod,
	);

	function changeRequestPeriod(event: Event) {
		const period = (event.currentTarget as HTMLSelectElement).value as Scenario["requestPeriod"];
		if (period === requestPeriod) return;
		requestsPerPeriod = period === "day" ? requestsPerMonth / daysPerMonth : requestsPerMonth;
		requestPeriod = period;
	}
	let assumptions = $state("");
	let loading = $state(true);
	let saving = $state(false);
	let message = $state<string | null>(null);
	let error = $state<string | null>(null);
	let loadFailed = $state(false);
	/** Whose plan is shown; null when nobody has saved one and the numbers are only a starting point. */
	let source = $state<Profile["scope"] | null>(null);

	// What was last loaded or saved: Save and Cancel only act on a difference from it.
	type Fields = Scenario & { name: string; assumptions: string };
	let lastSaved = $state<Fields | null>(null);
	const fields = (): Fields => ({ name, requestsPerPeriod, requestPeriod, inputTokensPerRequest, outputTokensPerRequest, daysPerMonth, assumptions });
	const changed = $derived(!loading && lastSaved !== null && JSON.stringify(fields()) !== JSON.stringify(lastSaved));

	$effect(() => {
		dirty = changed && !readOnly;
	});
	/** Saving makes this project its own plan, so it is offered even when the numbers stay as they are. */
	const canSave = $derived(changed || source !== "project");

	function snapshot() {
		lastSaved = fields();
	}

	function cancel() {
		if (!lastSaved) return;
		({ name, requestsPerPeriod, requestPeriod, inputTokensPerRequest, outputTokensPerRequest, daysPerMonth, assumptions } = lastSaved);
		message = null;
		error = null;
	}

	$effect(() => {
		void load();
	});

	async function load() {
		loading = true;
		loadFailed = false;
		error = null;
		try {
			const params = new URLSearchParams({ projectId });
			const response = await fetch(`/api/orgs/${orgId}/finops/workload-profiles?${params}`);
			const data = (await response.json()) as { profile?: Profile; error?: string };
			if (!response.ok) throw new Error(data.error ?? "Failed to load workload profile");
			if (data.profile) {
				source = data.profile.scope;
				const base = data.profile.scenarios.base;
				name = data.profile.name;
				requestsPerPeriod = base.requestsPerPeriod;
				requestPeriod = base.requestPeriod;
				inputTokensPerRequest = base.inputTokensPerRequest;
				outputTokensPerRequest = base.outputTokensPerRequest;
				daysPerMonth = base.daysPerMonth;
				assumptions = (data.profile.assumptions ?? []).join("\n");
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workload profile";
			loadFailed = true;
		} finally {
			loading = false;
			snapshot();
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		error = null;
		message = null;
		try {
			const response = await fetch(`/api/orgs/${orgId}/finops/workload-profiles`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					scope: "project",
					projectId,
					name: name.trim() || "Base workload",
					scenarios: {
						base: {
							requestsPerPeriod,
							requestPeriod,
							inputTokensPerRequest,
							outputTokensPerRequest,
							daysPerMonth,
						},
					},
					assumptions: assumptions
						.split("\n")
						.map((value) => value.trim())
						.filter(Boolean),
				}),
			});
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? "Failed to save workload profile");
			source = "project";
			message = "Plan saved.";
			snapshot();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save workload profile";
		} finally {
			saving = false;
		}
	}
</script>

<SettingsSection
	id="workload-planning"
	title="Workload planning"
	description="Your expected request volume and token use. Monthly cost estimates and monthly budget limits are worked out from it."
>
	{#if loading}
		<p class="text-sm text-ink-subtle">Loading planning scenario…</p>
	{:else if loadFailed}
		<p class="text-sm text-danger" role="alert">{error} <button type="button" class="link" onclick={load}>Retry</button></p>
	{:else}
		{#if source === null}
			<p class="notice notice--info mb-4 text-sm">Not set yet, so nothing has a monthly cost estimate. {readOnly ? "" : "These numbers are only a starting point: change them if needed, then save."}</p>
		{:else if source !== "project"}
			<p class="notice notice--info mb-4 text-sm">Using the {source}'s plan.{readOnly ? "" : " Saving here makes a separate plan for this project."}</p>
		{/if}
		<form class="grid gap-4 sm:grid-cols-3" onsubmit={save} oninput={() => (message = null)} oninvalidcapture={(event) => {
			const field = event.target as HTMLElement;
			const advanced = field.closest("details");
			if (advanced) advanced.open = true;
		}}>
			<fieldset disabled={readOnly} class="contents">
			<label class="text-sm">
				<span class="mb-1 block font-medium text-ink">Requests per month</span>
				{#if requestPeriod === "day"}
					<input class="form-input w-full" type="number" value={requestsPerMonth} readonly />
					<span class="mt-1 block text-xs text-ink-subtle">Calculated from the daily schedule in Advanced.</span>
				{:else}
					<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} required />
				{/if}
			</label>
			<label class="text-sm">
				<span class="mb-1 block font-medium text-ink">Input tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={inputTokensPerRequest} required />
			</label>
			<label class="text-sm">
				<span class="mb-1 block font-medium text-ink">Output tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={outputTokensPerRequest} required />
			</label>
			<details class="sm:col-span-3">
				<summary class="cursor-pointer text-sm font-medium text-ink-muted hover:text-ink">Advanced: daily volume, name, assumptions</summary>
				<div class="mt-3 grid gap-4 sm:grid-cols-3">
					<label class="text-sm">
						<span class="mb-1 block font-medium text-ink">Request period</span>
						<select class="form-input w-full" value={requestPeriod} onchange={changeRequestPeriod}>
							<option value="month">Per month</option>
							<option value="day">Per day</option>
						</select>
					</label>
					{#if requestPeriod === "day"}
						<label class="text-sm">
							<span class="mb-1 block font-medium text-ink">Requests per day</span>
							<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} required />
						</label>
						<label class="text-sm">
							<span class="mb-1 block font-medium text-ink">Active days per month</span>
							<input class="form-input w-full" type="number" min="1" max="31" step="any" bind:value={daysPerMonth} required />
						</label>
					{/if}
					<label class="text-sm">
						<span class="mb-1 block font-medium text-ink">Scenario name</span>
						<input class="form-input w-full" bind:value={name} maxlength="120" />
					</label>
					<label class="text-sm sm:col-span-3">
						<span class="mb-1 block font-medium text-ink">Assumptions (optional, one per line)</span>
						<textarea class="form-input min-h-20 w-full" bind:value={assumptions}></textarea>
					</label>
				</div>
			</details>
			{#if !readOnly}
				<div class="flex flex-wrap items-center justify-end gap-2 sm:col-span-3">
					{#if error}
						<p class="mr-auto text-sm text-danger" role="alert">{error}</p>
					{:else if message}
						<p class="mr-auto text-sm text-emerald-700 dark:text-emerald-400" role="status">{message}</p>
					{/if}
					{#if changed}
						<button type="button" class="btn btn--ghost text-sm" disabled={saving} onclick={cancel}>Cancel</button>
					{/if}
					<button aria-busy={saving} class="btn btn--primary text-sm" type="submit" disabled={saving || !canSave}>
						{saving ? "Saving…" : "Save plan"}
					</button>
				</div>
			{/if}
			</fieldset>
		</form>
		{#if readOnly}
			{#if error}<p class="mt-3 text-sm text-danger" role="alert">{error}</p>{/if}
			<p class="mt-3 text-xs text-ink-subtle">You can view this scenario; changing it needs permission to update the project.</p>
		{/if}
	{/if}
</SettingsSection>
