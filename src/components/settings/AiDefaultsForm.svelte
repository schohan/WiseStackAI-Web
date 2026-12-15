<script lang="ts">
	/**
	 * An org's AI defaults: the model per kind of input and the generation credit limits. Used on
	 * Settings → AI defaults and as an onboarding step, where one click keeps the defaults.
	 */
	import { onMount } from "svelte";
	import ModelChoiceRow from "./ModelChoiceRow.svelte";

	interface ModelRow {
		useCaseId: string;
		label: string;
		description: string;
		inUse: boolean;
		inferenceId: string | null;
		displayName: string | null;
		source: "org" | "settings" | "environment" | "default" | "unset";
	}

	interface AiDefaults {
		models: ModelRow[];
		canSelectModels: boolean;
		maxCreditsPerGeneration: number;
		monthlyGenerationBudget: number | null;
		saved: boolean;
		balance: number;
		spentThisMonth: number;
	}

	interface Props {
		orgId: string;
		mode?: "settings" | "onboarding";
		/** Onboarding: called after the defaults are saved. */
		oncontinue?: () => void;
	}

	let { orgId, mode = "settings", oncontinue }: Props = $props();

	let data = $state<AiDefaults | null>(null);
	let loadError = $state<string | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let perGeneration = $state("");
	let budgetOn = $state(false);
	let budget = $state("");

	const url = $derived(`/api/orgs/${orgId}/ai-defaults`);
	const rows = $derived((data?.models ?? []).filter((row) => mode === "settings" || row.inUse));

	function sourceText(row: ModelRow): string {
		if (row.source === "org") return "Chosen for your organization";
		if (row.source === "unset") return "Not available";
		return "Platform default";
	}

	function apply(next: AiDefaults) {
		data = next;
		perGeneration = String(next.maxCreditsPerGeneration);
		budgetOn = next.monthlyGenerationBudget !== null;
		budget = next.monthlyGenerationBudget !== null ? String(next.monthlyGenerationBudget) : "";
	}

	async function load() {
		loadError = null;
		const res = await fetch(url, { credentials: "include" });
		const body = (await res.json().catch(() => ({}))) as AiDefaults & { error?: string };
		if (!res.ok) {
			loadError = body.error ?? "Could not load AI defaults";
			return;
		}
		apply(body);
	}

	async function put(body: Record<string, unknown>): Promise<boolean> {
		busy = true;
		error = null;
		notice = null;
		try {
			const res = await fetch(url, {
				method: "PUT",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const next = (await res.json().catch(() => ({}))) as AiDefaults & { error?: string };
			if (!res.ok) {
				error = next.error ?? "Could not save";
				return false;
			}
			apply(next);
			return true;
		} catch {
			error = "Network error. Please try again.";
			return false;
		} finally {
			busy = false;
		}
	}

	async function search(useCaseId: string, query: string) {
		const res = await fetch(`${url}?useCase=${encodeURIComponent(useCaseId)}&search=${encodeURIComponent(query)}`, {
			credentials: "include",
		});
		const body = (await res.json().catch(() => ({}))) as { models?: Array<{ inferenceId: string; displayName: string; providerSlug: string }> };
		return res.ok ? (body.models ?? []) : [];
	}

	function limitsBody(): Record<string, unknown> | null {
		const perValue = Number(perGeneration);
		if (!Number.isInteger(perValue) || perValue < 1) {
			error = "Enter the most credits per generation as a whole number.";
			return null;
		}
		const budgetValue = Number(budget);
		if (budgetOn && (!Number.isInteger(budgetValue) || budgetValue < 1)) {
			error = "Enter the monthly budget as a whole number, or turn it off.";
			return null;
		}
		return { maxCreditsPerGeneration: perValue, monthlyGenerationBudget: budgetOn ? budgetValue : null };
	}

	async function saveLimits() {
		const body = limitsBody();
		if (!body) return;
		if (await put(body)) {
			if (mode === "onboarding") oncontinue?.();
			else notice = "Saved.";
		}
	}

	onMount(() => {
		void load();
	});
</script>

{#if loadError}
	<p role="alert" class="text-sm text-red-700 dark:text-red-300">{loadError}
		<button type="button" class="link" onclick={load}>Retry</button>
	</p>
{:else if !data}
	<p class="text-sm text-slate-500">Loading AI defaults…</p>
{:else}
	<div class="space-y-5">
		<div class="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900/40 dark:text-slate-200">
			Your organization has <strong>{data.balance.toLocaleString()} credits</strong>.
			Drafting test cases costs 2 credits a case; generating a dataset costs 2 a case and 1 a document.
			{#if data.spentThisMonth > 0}Drafting and generation used {data.spentThisMonth.toLocaleString()} this month.{/if}
		</div>

		<section class="space-y-3" aria-labelledby="ai-models-title">
			<div>
				<h2 id="ai-models-title" class="text-base font-semibold text-slate-900 dark:text-white">Models for drafting and generating datasets</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{mode === "onboarding"
						? rows.some((row) => row.source === "org")
							? "You can change these again later in Settings → AI defaults."
							: "These are the platform defaults and work as they are. You can change them now or later in Settings → AI defaults."
						: "Each kind of input has its own model. Keep the platform default, or choose one your model access allows."}
				</p>
			</div>
			{#if !data.canSelectModels}
				<p class="text-sm text-amber-800 dark:text-amber-200">No model provider is connected yet, so models can't be chosen. Contact your platform admin.</p>
			{/if}
			{#each rows as row (row.useCaseId)}
				<ModelChoiceRow
					label={row.label}
					description={row.description}
					inUse={row.inUse}
					inferenceId={row.inferenceId}
					displayName={row.displayName}
					sourceText={sourceText(row)}
					canSelect={data.canSelectModels}
					disabled={busy}
					search={(query) => search(row.useCaseId, query)}
					onchoose={async (inferenceId) => { await put({ models: { [row.useCaseId]: inferenceId } }); }}
					resetLabel={row.source === "org" ? "Use the platform default" : undefined}
					onreset={row.source === "org" ? async () => { await put({ models: { [row.useCaseId]: null } }); } : undefined}
				/>
			{/each}
		</section>

		<section class="card space-y-4 p-4" aria-labelledby="ai-limits-title">
			<div>
				<h2 id="ai-limits-title" class="text-base font-semibold text-slate-900 dark:text-white">Spending limits</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400">Drafting and generation stop before they start when they would pass these limits or your balance.</p>
			</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label class="form-label text-xs" for="ai-per-generation">Most credits one generation may use</label>
					<input id="ai-per-generation" class="form-input w-full text-sm" inputmode="numeric" disabled={busy} bind:value={perGeneration} />
				</div>
				<div>
					<label class="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
						<input type="checkbox" bind:checked={budgetOn} disabled={busy} />
						Monthly budget for generation
					</label>
					<input class="form-input mt-1 w-full text-sm" inputmode="numeric" aria-label="Monthly budget in credits"
						placeholder="e.g. 5000" disabled={busy || !budgetOn} bind:value={budget} />
					<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Org admins are told at 80%.</p>
				</div>
			</div>
		</section>

		{#if error}<p role="alert" class="text-sm text-red-700 dark:text-red-300">{error}</p>{/if}
		{#if notice}<p role="status" class="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>{/if}

		<div class="flex justify-end">
			<button aria-busy={busy} type="button" class="btn btn--primary" disabled={busy} onclick={saveLimits}>
				{busy ? "Saving…" : mode === "onboarding" ? "Use these defaults" : "Save limits"}
			</button>
		</div>
	</div>
{/if}
