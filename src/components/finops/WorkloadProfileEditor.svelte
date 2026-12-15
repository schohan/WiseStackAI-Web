<script lang="ts">
	import { onMount } from "svelte";
	interface Scenario {
		requestsPerPeriod: number;
		requestPeriod: "day" | "month";
		inputTokensPerRequest: number;
		outputTokensPerRequest: number;
		daysPerMonth: number;
	}

	interface Profile {
		name: string;
		scenarios: { base: Scenario };
		assumptions?: string[];
	}

	interface Props {
		orgId: string;
		projectId: string;
		readOnly?: boolean;
	}

	let { orgId, projectId, readOnly = false }: Props = $props();
	let name = $state("Base workload");
	let requestsPerPeriod = $state(10000);
	let requestPeriod = $state<"day" | "month">("month");
	let inputTokensPerRequest = $state(1000);
	let outputTokensPerRequest = $state(250);
	let daysPerMonth = $state(30);
	const requestsPerMonth = $derived(
		requestPeriod === "day" ? requestsPerPeriod * daysPerMonth : requestsPerPeriod,
	);
	let section: HTMLElement;

	onMount(() => {
		if (window.location.hash === "#workload-planning") section.scrollIntoView();
	});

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

	$effect(() => {
		void load();
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({ projectId });
			const response = await fetch(`/api/orgs/${orgId}/finops/workload-profiles?${params}`);
			const data = (await response.json()) as { profile?: Profile; error?: string };
			if (!response.ok) throw new Error(data.error ?? "Failed to load workload profile");
			if (data.profile) {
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
		} finally {
			loading = false;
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
			message = "Planning scenario saved.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save workload profile";
		} finally {
			saving = false;
		}
	}
</script>

<section id="workload-planning" bind:this={section} class="card p-5 lg:col-span-2 scroll-mt-24">
	<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Workload planning</h2>
	<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
		Estimate model spend using your expected request volume and average token usage.
	</p>
	{#if loading}
		<p class="text-sm text-slate-500">Loading planning scenario…</p>
	{:else}
		<form class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onsubmit={save} oninvalidcapture={(event) => {
			const field = event.target as HTMLElement;
			const advanced = field.closest("details");
			if (advanced) advanced.open = true;
		}}>
			<fieldset disabled={readOnly} class="contents">
			<label class="text-sm">
				<span class="block font-medium mb-1">Requests per month</span>
				{#if requestPeriod === "day"}
					<input class="form-input w-full" type="number" value={requestsPerMonth} readonly />
					<span class="mt-1 block text-xs text-slate-500">Calculated from the daily schedule in Advanced.</span>
				{:else}
					<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} required />
				{/if}
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Average input tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={inputTokensPerRequest} required />
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Average output tokens per request</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={outputTokensPerRequest} required />
			</label>
			<details class="sm:col-span-2 lg:col-span-3">
				<summary class="cursor-pointer text-sm font-medium">Advanced</summary>
				<div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					<label class="text-sm">
						<span class="block font-medium mb-1">Request period</span>
						<select class="form-input w-full" value={requestPeriod} onchange={changeRequestPeriod}>
							<option value="month">Per month</option>
							<option value="day">Per day</option>
						</select>
					</label>
					{#if requestPeriod === "day"}
						<label class="text-sm">
							<span class="block font-medium mb-1">Requests per day</span>
							<input class="form-input w-full" type="number" min="0" step="any" bind:value={requestsPerPeriod} required />
						</label>
						<label class="text-sm">
							<span class="block font-medium mb-1">Active days per month</span>
							<input class="form-input w-full" type="number" min="1" max="31" step="any" bind:value={daysPerMonth} required />
						</label>
					{/if}
					<label class="text-sm">
						<span class="block font-medium mb-1">Scenario name</span>
						<input class="form-input w-full" bind:value={name} maxlength="120" />
					</label>
					<label class="text-sm sm:col-span-2 lg:col-span-3">
						<span class="block font-medium mb-1">Assumptions (optional, one per line)</span>
						<textarea class="form-input w-full min-h-20" bind:value={assumptions}></textarea>
					</label>
				</div>
			</details>
			<div class="sm:col-span-2 lg:col-span-3 flex items-center gap-3">
				<button aria-busy={saving} class="btn btn--primary text-sm" type="submit" disabled={saving}>
					{saving ? "Saving…" : "Save planning scenario"}
				</button>
				{#if message}<p class="text-sm text-emerald-600">{message}</p>{/if}
				{#if error}<p class="text-sm text-red-600" role="alert">{error}</p>{/if}
			</div>
			</fieldset>
		</form>
		{#if readOnly}<p class="mt-3 text-xs text-slate-500">You can view this scenario, but project.update is required to edit it.</p>{/if}
	{/if}
</section>
