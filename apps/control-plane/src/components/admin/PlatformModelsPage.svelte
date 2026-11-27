<script lang="ts">
	import { onMount } from "svelte";

	interface UseCaseRow {
		useCaseId: string;
		label: string;
		description: string;
		envKey: string;
		inferenceId: string | null;
		displayName: string | null;
		source: "settings" | "environment" | "unset";
		environmentInferenceId: string | null;
	}

	interface EligibleModel {
		inferenceId: string;
		displayName: string;
		providerSlug: string;
	}

	interface Listing {
		canSelect: boolean;
		modes: { synthesisMode: "mock" | "live" | null; inferenceMode: "mock" | "live" | null };
		useCases: UseCaseRow[];
		models: EligibleModel[];
	}

	let listing = $state<Listing | null>(null);
	let loadError = $state<string | null>(null);
	let search = $state("");
	let matches = $state<EligibleModel[]>([]);
	let searching = $state(false);
	let savingId = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let searchTimer: ReturnType<typeof setTimeout> | null = null;

	const sourceLabel: Record<UseCaseRow["source"], string> = {
		settings: "Settings",
		environment: "Environment",
		unset: "Not set",
	};

	function modeLabel(mode: "mock" | "live" | null): string {
		if (mode === "mock") return "mock";
		if (mode === "live") return "live";
		return "unavailable";
	}

	async function load() {
		loadError = null;
		const res = await fetch("/api/admin/platform-models", { credentials: "include" });
		const data = (await res.json().catch(() => ({}))) as Listing & { error?: string };
		if (!res.ok) {
			loadError = data.error ?? "Could not load platform models";
			return;
		}
		listing = data;
	}

	async function runSearch(query: string) {
		searching = true;
		const res = await fetch(`/api/admin/platform-models?search=${encodeURIComponent(query)}`, {
			credentials: "include",
		});
		const data = (await res.json().catch(() => ({}))) as { models?: EligibleModel[] };
		matches = res.ok ? (data.models ?? []) : [];
		searching = false;
	}

	function onSearchInput(value: string) {
		search = value;
		if (searchTimer) clearTimeout(searchTimer);
		if (value.trim().length < 2) {
			matches = [];
			searching = false;
			return;
		}
		searchTimer = setTimeout(() => {
			void runSearch(value.trim());
		}, 200);
	}

	async function save(useCaseId: string, inferenceId: string | null) {
		savingId = useCaseId;
		actionError = null;
		const res = await fetch("/api/admin/platform-models", {
			method: "PUT",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ useCase: useCaseId, inferenceId }),
		});
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		savingId = null;
		if (!res.ok) {
			actionError = data.error ?? "Could not save";
			return;
		}
		search = "";
		matches = [];
		await load();
	}

	onMount(() => {
		void load();
	});
</script>

{#if loadError}
	<p class="text-sm text-red-700 dark:text-red-300">{loadError}</p>
{:else if !listing}
	<p class="text-sm text-slate-500">Loading platform models…</p>
{:else}
	<div class="space-y-4">
		<div class="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-slate-200">
			<p>
				Execution plane synthesis mode:
				<span class="font-medium">{modeLabel(listing.modes.synthesisMode)}</span>.
				Eval inference mode:
				<span class="font-medium">{modeLabel(listing.modes.inferenceMode)}</span>.
			</p>
			{#if listing.modes.synthesisMode === "mock"}
				<p class="mt-1 text-slate-500 dark:text-slate-400">
					Synthesis is mock, so the model saved here is recorded on the job and is not called.
				</p>
			{:else if listing.modes.synthesisMode === null}
				<p class="mt-1 text-slate-500 dark:text-slate-400">
					The execution plane did not report its mode. Mock mode does not call the saved model.
				</p>
			{/if}
		</div>

		{#if !listing.canSelect}
			<p class="text-sm text-amber-800 dark:text-amber-200">
				Add an active provider connection before choosing a model.
			</p>
		{/if}

		{#if actionError}
			<p class="text-sm text-red-700 dark:text-red-300">{actionError}</p>
		{/if}

		{#each listing.useCases as useCase (useCase.useCaseId)}
			<section class="rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{useCase.label}</h2>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">{useCase.description}</p>
					</div>
					<span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-gray-800 dark:text-slate-200">
						{sourceLabel[useCase.source]}
					</span>
				</div>
				<p class="mt-3 text-sm text-slate-800 dark:text-slate-100">
					{#if useCase.inferenceId}
						{useCase.displayName ?? useCase.inferenceId}
						<span class="font-mono text-xs text-slate-500">({useCase.inferenceId})</span>
					{:else}
						No model selected.
					{/if}
				</p>
				<p class="mt-1 text-xs text-slate-500">
					Environment {useCase.envKey}:
					{useCase.environmentInferenceId ?? "unset"}
				</p>

				{#if listing.canSelect}
					<label class="mt-4 block text-sm">
						<span class="text-xs font-medium text-slate-500">Search inference models</span>
						<input
							class="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-950"
							placeholder="Type at least 2 characters"
							value={search}
							oninput={(event) => onSearchInput(event.currentTarget.value)}
						/>
					</label>
					{#if searching}
						<p class="mt-2 text-xs text-slate-500">Searching…</p>
					{:else if search.trim().length >= 2 && matches.length === 0}
						<p class="mt-2 text-xs text-slate-500">No eligible models match that search.</p>
					{:else if matches.length > 0}
						<ul class="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-gray-800 dark:border-gray-700">
							{#each matches as model (model.inferenceId)}
								<li>
									<button
										type="button"
										class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-gray-800"
										disabled={savingId === useCase.useCaseId}
										onclick={() => save(useCase.useCaseId, model.inferenceId)}
									>
										<span>
											{model.displayName}
											<span class="font-mono text-xs text-slate-500">{model.inferenceId}</span>
										</span>
										<span class="text-xs text-brand-700 dark:text-brand-300">Use</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				{/if}

				{#if useCase.source === "settings"}
					<button
						type="button"
						class="mt-3 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
						disabled={savingId === useCase.useCaseId}
						onclick={() => save(useCase.useCaseId, null)}
					>
						Clear override
					</button>
				{/if}
			</section>
		{/each}
	</div>
{/if}
