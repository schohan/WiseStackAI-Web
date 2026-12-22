<script lang="ts">
	import type { MeasuredTokens } from "../../lib/features/finops/workflows/portfolio/measured-tokens";
	import { requestsPerMonth as monthly, STARTING_SOURCES, STARTING_WORKLOAD, workloadSources, type WorkloadSources } from "../../lib/find/workload-defaults";
	import NumberSourceBadge from "./NumberSourceBadge.svelte";
	import UsageImport from "./UsageImport.svelte";
	import type { MonthlyUsage } from "../../lib/find/usage-export";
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
		scenarios: { base: Scenario; low?: Scenario; high?: Scenario };
		sources?: WorkloadSources;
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
	const requestsPerMonth = $derived(monthly({ requestsPerPeriod, requestPeriod, daysPerMonth }));
	/** Requests per month at each end of the range; empty when not given. */
	let lowRequests = $state<number | null>(null);
	let highRequests = $state<number | null>(null);
	let sources = $state<WorkloadSources>({ ...STARTING_SOURCES });
	/** What the project's own live runs averaged; null when it has none. */
	let measured = $state<MeasuredTokens | null>(null);
	const usingMeasured = $derived(
		measured !== null && inputTokensPerRequest === measured.inputTokensPerRequest && outputTokensPerRequest === measured.outputTokensPerRequest
			&& sources.inputTokens === "measured" && sources.outputTokens === "measured",
	);

	function useMeasured() {
		if (!measured) return;
		inputTokensPerRequest = measured.inputTokensPerRequest;
		outputTokensPerRequest = measured.outputTokensPerRequest;
		sources = { ...sources, inputTokens: "measured", outputTokens: "measured" };
		message = null;
	}

	/** Fills the form from production totals; nothing is kept until the plan is saved. */
	function useUsage(usage: MonthlyUsage) {
		requestPeriod = "month";
		requestsPerPeriod = usage.requestsPerMonth;
		sources.requests = "usage";
		if (usage.inputTokensPerRequest !== null) {
			inputTokensPerRequest = usage.inputTokensPerRequest;
			sources.inputTokens = "usage";
		}
		if (usage.outputTokensPerRequest !== null) {
			outputTokensPerRequest = usage.outputTokensPerRequest;
			sources.outputTokens = "usage";
		}
		// A range that no longer holds the real volume was a guess it has replaced.
		if (lowRequests !== null && lowRequests > requestsPerPeriod) lowRequests = null;
		if (highRequests !== null && highRequests < requestsPerPeriod) highRequests = null;
		message = null;
	}

	const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;
	const measuredFrom = $derived(
		measured
			? `${plural(measured.answers, "answer")}${measured.approvedOnly ? " from the approved model" : ""} in ${plural(measured.runs, measured.source === "benchmark" ? "recent benchmark run" : "recent comparison")}`
			: "",
	);

	/** An end of the range: the same request, at another volume. */
	function atVolume(requests: number | null): Scenario | undefined {
		return requests == null
			? undefined
			: { requestsPerPeriod: requests, requestPeriod: "month", inputTokensPerRequest, outputTokensPerRequest, daysPerMonth };
	}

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
	type Fields = Scenario & { name: string; assumptions: string; lowRequests: number | null; highRequests: number | null; sources: WorkloadSources };
	let lastSaved = $state<Fields | null>(null);
	const fields = (): Fields => ({ name, requestsPerPeriod, requestPeriod, inputTokensPerRequest, outputTokensPerRequest, daysPerMonth, assumptions, lowRequests, highRequests, sources: { ...sources } });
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
		({ name, requestsPerPeriod, requestPeriod, inputTokensPerRequest, outputTokensPerRequest, daysPerMonth, assumptions, lowRequests, highRequests } = lastSaved);
		sources = { ...lastSaved.sources };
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
			const data = (await response.json()) as { profile?: Profile; measuredTokens?: MeasuredTokens | null; error?: string };
			if (!response.ok) throw new Error(data.error ?? "Failed to load workload profile");
			measured = data.measuredTokens ?? null;
			if (data.profile) {
				source = data.profile.scope;
				const base = data.profile.scenarios.base;
				name = data.profile.name;
				requestsPerPeriod = base.requestsPerPeriod;
				requestPeriod = base.requestPeriod;
				inputTokensPerRequest = base.inputTokensPerRequest;
				outputTokensPerRequest = base.outputTokensPerRequest;
				daysPerMonth = base.daysPerMonth;
				const { low, high } = data.profile.scenarios;
				lowRequests = low ? monthly(low) : null;
				highRequests = high ? monthly(high) : null;
				sources = { ...workloadSources({ ...base, requestsPerMonth: monthly(base) }, data.profile.sources) };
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
						low: atVolume(lowRequests),
						high: atVolume(highRequests),
					},
					sources,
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
		{#if !readOnly}<UsageImport onuse={useUsage} />{/if}
		<form class="grid gap-4 sm:grid-cols-3" onsubmit={save} oninput={() => (message = null)} oninvalidcapture={(event) => {
			const field = event.target as HTMLElement;
			const advanced = field.closest("details");
			if (advanced) advanced.open = true;
		}}>
			<fieldset disabled={readOnly} class="contents">
			{#if measured}
				<div class="notice notice--info flex flex-wrap items-center justify-between gap-2 text-sm sm:col-span-3">
					<p>
						Your runs averaged <strong>{measured.inputTokensPerRequest.toLocaleString()} tokens in</strong> and <strong>{measured.outputTokensPerRequest.toLocaleString()} out</strong> per request ({measuredFrom}). Production requests may be longer or shorter than your test prompts.
					</p>
					{#if usingMeasured}
						<span class="text-xs">In use</span>
					{:else if !readOnly}
						<button type="button" class="btn btn--secondary text-sm" onclick={useMeasured}>Use these token counts</button>
					{/if}
				</div>
			{/if}
			<label class="flex flex-col justify-end text-sm">
				<span class="mb-1 block font-medium text-ink">Requests per month</span>
				{#if requestPeriod === "day"}
					<input class="form-input w-full" type="number" value={requestsPerMonth} readonly />
					<span class="mt-1 block text-xs text-ink-subtle">Calculated from the daily schedule in Advanced.</span>
				{:else}
					<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} oninput={() => (sources.requests = "estimate")} required />
				{/if}
				<span class="mt-1 block"><NumberSourceBadge source={sources.requests} /></span>
			</label>
			<label class="flex flex-col justify-end text-sm">
				<span class="mb-1 block font-medium text-ink">Input tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={inputTokensPerRequest} oninput={() => (sources.inputTokens = "estimate")} required />
				<span class="mt-1 block"><NumberSourceBadge source={sources.inputTokens} /></span>
			</label>
			<label class="flex flex-col justify-end text-sm">
				<span class="mb-1 block font-medium text-ink">Output tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={outputTokensPerRequest} oninput={() => (sources.outputTokens = "estimate")} required />
				<span class="mt-1 block"><NumberSourceBadge source={sources.outputTokens} /></span>
			</label>
			<fieldset class="sm:col-span-3">
				<legend class="text-sm font-medium text-ink">Request range (optional)</legend>
				<p class="text-xs text-ink-subtle">Not sure of the volume? Give a low and a high month, and Planning shows the cost as a range.</p>
				<div class="mt-2 grid gap-4 sm:grid-cols-3">
					<label class="text-sm">
						<span class="mb-1 block text-ink-muted">Low, per month</span>
						<input class="form-input w-full" type="number" min="0" max={requestsPerMonth} step="any" bind:value={lowRequests} />
					</label>
					<label class="text-sm">
						<span class="mb-1 block text-ink-muted">High, per month</span>
						<input class="form-input w-full" type="number" min={requestsPerMonth} step="any" bind:value={highRequests} />
					</label>
				</div>
			</fieldset>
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
							<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} oninput={() => (sources.requests = "estimate")} required />
						</label>
						<label class="text-sm">
							<span class="mb-1 block font-medium text-ink">Active days per month</span>
							<input class="form-input w-full" type="number" min="1" max="31" step="any" bind:value={daysPerMonth} oninput={() => (sources.requests = "estimate")} required />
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
