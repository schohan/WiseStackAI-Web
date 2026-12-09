<script lang="ts">
	import { onMount } from "svelte";
	import ModelChoiceRow from "../settings/ModelChoiceRow.svelte";

	interface UseCaseRow {
		useCaseId: string;
		label: string;
		description: string;
		envKey: string | null;
		inUse: boolean;
		inferenceId: string | null;
		displayName: string | null;
		source: "org" | "settings" | "environment" | "default" | "unset";
		environmentInferenceId: string | null;
		defaultInferenceId: string | null;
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
	}

	let listing = $state<Listing | null>(null);
	let loadError = $state<string | null>(null);
	let savingId = $state<string | null>(null);
	let actionError = $state<string | null>(null);

	const sourceLabel: Record<UseCaseRow["source"], string> = {
		org: "Organization",
		settings: "Chosen here",
		environment: "Environment",
		default: "Default",
		unset: "Not set",
	};

	function modeLabel(mode: "mock" | "live" | null): string {
		if (mode === "mock") return "mock";
		if (mode === "live") return "live";
		return "unavailable";
	}

	function details(useCase: UseCaseRow): string[] {
		const lines: string[] = [];
		if (!useCase.inUse && !useCase.defaultInferenceId) {
			lines.push("No default: one is picked automatically when a feature starts using this.");
		} else if (useCase.source !== "default") {
			lines.push(`Default: ${useCase.defaultInferenceId ?? "none yet (picked when first needed)"}`);
		} else {
			lines.push("Picked automatically: a cheap model your provider connections can call that suits this input.");
		}
		if (useCase.envKey) lines.push(`Environment ${useCase.envKey}: ${useCase.environmentInferenceId ?? "unset"}`);
		return lines;
	}

	async function load() {
		loadError = null;
		const res = await fetch("/api/admin/platform-models", { credentials: "include" });
		const data = (await res.json().catch(() => ({}))) as Listing & { error?: string };
		if (!res.ok) {
			loadError = data.error ?? "Could not load default models";
			return;
		}
		listing = data;
	}

	async function search(useCaseId: string, query: string): Promise<EligibleModel[]> {
		const res = await fetch(
			`/api/admin/platform-models?useCase=${encodeURIComponent(useCaseId)}&search=${encodeURIComponent(query)}`,
			{ credentials: "include" },
		);
		const data = (await res.json().catch(() => ({}))) as { models?: EligibleModel[] };
		return res.ok ? (data.models ?? []) : [];
	}

	async function save(useCaseId: string, body: Record<string, unknown>) {
		savingId = useCaseId;
		actionError = null;
		const res = await fetch("/api/admin/platform-models", {
			method: "PUT",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ useCase: useCaseId, ...body }),
		});
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		savingId = null;
		if (!res.ok) {
			actionError = data.error ?? "Could not save";
			return;
		}
		await load();
	}

	onMount(() => {
		void load();
	});
</script>

{#if loadError}
	<p class="text-sm text-red-700 dark:text-red-300">{loadError}</p>
{:else if !listing}
	<p class="text-sm text-slate-500">Loading default models…</p>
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
					Synthesis is mock, so the models here are recorded on each job and not called.
				</p>
			{:else if listing.modes.synthesisMode === null}
				<p class="mt-1 text-slate-500 dark:text-slate-400">
					The execution plane did not report its mode. Mock mode does not call these models.
				</p>
			{/if}
		</div>

		{#if !listing.canSelect}
			<p class="text-sm text-amber-800 dark:text-amber-200">
				Add an active provider connection. Until then no default can be picked and drafting fails for every organization.
			</p>
		{/if}

		{#if actionError}
			<p role="alert" class="text-sm text-red-700 dark:text-red-300">{actionError}</p>
		{/if}

		{#each listing.useCases as useCase (useCase.useCaseId)}
			<ModelChoiceRow
				label={useCase.label}
				description={useCase.description}
				inUse={useCase.inUse}
				inferenceId={useCase.inferenceId}
				displayName={useCase.displayName}
				sourceText={sourceLabel[useCase.source]}
				details={details(useCase)}
				canSelect={listing.canSelect}
				disabled={savingId === useCase.useCaseId}
				search={(query) => search(useCase.useCaseId, query)}
				onchoose={(inferenceId) => save(useCase.useCaseId, { inferenceId })}
				resetLabel={useCase.source === "settings" ? (useCase.defaultInferenceId ? "Reset to default" : "Clear") : undefined}
				onreset={useCase.source === "settings" ? () => save(useCase.useCaseId, { inferenceId: null }) : undefined}
				secondaryLabel={listing.canSelect && useCase.inUse ? "Pick the default again" : undefined}
				onsecondary={listing.canSelect && useCase.inUse ? () => save(useCase.useCaseId, { action: "repickDefault" }) : undefined}
			/>
		{/each}
	</div>
{/if}
