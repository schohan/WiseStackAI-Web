<script lang="ts">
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
		workspaceId: string;
		readOnly?: boolean;
	}

	let { orgId, workspaceId, readOnly = false }: Props = $props();
	let name = $state("Base workload");
	let requestsPerPeriod = $state(10000);
	let requestPeriod = $state<"day" | "month">("month");
	let inputTokensPerRequest = $state(1000);
	let outputTokensPerRequest = $state(250);
	let daysPerMonth = $state(30);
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
			const params = new URLSearchParams({ workspaceId });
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
					scope: "workspace",
					workspaceId,
					name: name.trim(),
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

<section class="card p-5 lg:col-span-2">
	<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Workload planning</h2>
	<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
		Define the named base scenario used for model cost projections. Input and output tokens are priced separately.
	</p>
	{#if loading}
		<p class="text-sm text-slate-500">Loading planning scenario…</p>
	{:else}
		<form class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onsubmit={save}>
			<fieldset disabled={readOnly} class="contents">
			<label class="text-sm sm:col-span-2 lg:col-span-1">
				<span class="block font-medium mb-1">Scenario name</span>
				<input class="form-input w-full" bind:value={name} required maxlength="120" />
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Requests</span>
				<input class="form-input w-full" type="number" min="0" bind:value={requestsPerPeriod} required />
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Request period</span>
				<select class="form-input w-full" bind:value={requestPeriod}>
					<option value="month">Per month</option>
					<option value="day">Per day</option>
				</select>
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Input tokens / request</span>
				<input class="form-input w-full" type="number" min="0" bind:value={inputTokensPerRequest} required />
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Output tokens / request</span>
				<input class="form-input w-full" type="number" min="0" bind:value={outputTokensPerRequest} required />
			</label>
			<label class="text-sm">
				<span class="block font-medium mb-1">Active days / month</span>
				<input class="form-input w-full" type="number" min="1" max="31" bind:value={daysPerMonth} required />
			</label>
			<label class="text-sm sm:col-span-2 lg:col-span-3">
				<span class="block font-medium mb-1">Assumptions (one per line)</span>
				<textarea class="form-input w-full min-h-20" bind:value={assumptions}></textarea>
			</label>
			<div class="sm:col-span-2 lg:col-span-3 flex items-center gap-3">
				<button class="btn btn--primary text-sm" type="submit" disabled={saving || !name.trim()}>
					{saving ? "Saving…" : "Save planning scenario"}
				</button>
				{#if message}<p class="text-sm text-emerald-600">{message}</p>{/if}
				{#if error}<p class="text-sm text-red-600" role="alert">{error}</p>{/if}
			</div>
			</fieldset>
		</form>
		{#if readOnly}<p class="mt-3 text-xs text-slate-500">You can view this scenario, but preset.update is required to edit it.</p>{/if}
	{/if}
</section>
