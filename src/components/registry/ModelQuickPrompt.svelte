<script lang="ts">
	import { onDestroy } from "svelte";
	import CreditAction from "../shared/CreditAction.svelte";
	import { creditShortfallText, tightestLimitText } from "../../lib/features/billing/workflows/accounts/credit-limit-view";
	import { refreshCreditBalance, watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { promptPlaceholder, promptWaitingLabel } from "../../lib/generated-output";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import PromptPicker from "../prompts/PromptPicker.svelte";
	import {
		createQuickPrompt,
		fetchQuickPrompt,
		fetchQuickPromptEstimate,
		QUICK_PROMPT_CREDIT_COST,
		quickPromptIsActive,
		type QuickPromptRecord,
	} from "../../lib/quick-prompt-api";

	interface Props {
		orgId: string;
		inferenceId: string;
		modelName: string;
		status?: string;
		outputModalities?: string[];
		teamId?: string;
		projectId?: string;
	}

	let {
		orgId,
		inferenceId,
		modelName,
		status,
		outputModalities = [],
		teamId,
		projectId,
	}: Props = $props();

	let creditCost = $state(QUICK_PROMPT_CREDIT_COST);
	const canPrompt = $derived(status !== "deprecated" && status !== "inactive");

	let prompt = $state("");
	let templateId = $state<string | null>(null);
	let templateName = $state<string | null>(null);
	let baseline = $state<string | null>(null);
	let credits = $state<LiveCredits | null>(null);
	let balanceLoading = $state(true);
	let running = $state(false);
	let error = $state<string | null>(null);
	let result = $state<QuickPromptRecord | null>(null);
	let pollGeneration = 0;

	const placeholder = $derived(promptPlaceholder(outputModalities));
	const waitingLabel = $derived(promptWaitingLabel(outputModalities));
	const shortfall = $derived(credits ? creditShortfallText(credits, creditCost) : null);
	const insufficient = $derived(shortfall !== null);
	const canSubmit = $derived(
		canPrompt && !running && prompt.trim().length > 0 && !insufficient,
	);

	async function loadBalance() {
		balanceLoading = true;
		try {
			const estimate = await fetchQuickPromptEstimate(orgId);
			creditCost = estimate.creditsEstimated;
		} catch {
			// Keep the usual cost; the server checks again when the prompt is sent.
		} finally {
			balanceLoading = false;
		}
	}

	$effect(() => {
		void orgId;
		void loadBalance();
	});

	$effect(() => watchCreditBalance(orgId, (next) => (credits = next), projectId));

	onDestroy(() => {
		pollGeneration += 1;
	});

	function sleep(ms: number) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	async function runPrompt() {
		if (!canSubmit) return;
		const generation = ++pollGeneration;
		running = true;
		error = null;
		result = null;
		try {
			let current = await createQuickPrompt(orgId, {
				inferenceId,
				prompt: prompt.trim(),
				...(templateId ? { promptTemplateId: templateId } : {}),
				...(teamId ? { teamId } : {}),
				...(projectId ? { projectId } : {}),
			});
			if (generation !== pollGeneration) return;
			result = current;
			void refreshCreditBalance();
			while (generation === pollGeneration && quickPromptIsActive(current.status)) {
				await sleep(1200);
				if (generation !== pollGeneration) return;
				current = await fetchQuickPrompt(orgId, current._id);
				result = current;
			}
			await refreshCreditBalance();
		} catch (err) {
			if (generation === pollGeneration) {
				error = err instanceof Error ? err.message : "Failed to run prompt";
			}
		} finally {
			if (generation === pollGeneration) running = false;
		}
	}
</script>

<section id="quick-prompt" class="card">
	<div class="card-header">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Try this model</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
			Run one prompt against {modelName}. Each run uses {creditCost} credit from your organization's balance.
		</p>
	</div>
	<div class="card-body space-y-3">
		{#if !canPrompt}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				This model is {status} and cannot be prompted. You can still add it to a collection.
			</p>
		{:else}
			<label class="block text-sm font-medium text-slate-700 dark:text-slate-200" for="quick-prompt-input">
				Prompt
			</label>
			{#if projectId}
			<PromptPicker
				{orgId}
				{projectId}
				disabled={running}
				text={prompt}
				{templateId}
				{templateName}
				{baseline}
				onapply={(item) => {
					prompt = item.body;
					templateId = item.id;
					templateName = item.name;
					baseline = item.body;
				}}
				onclear={() => {
					templateId = null;
					templateName = null;
					baseline = null;
				}}
			/>
			{/if}
			<textarea
				id="quick-prompt-input"
				bind:value={prompt}
				rows="4"
				disabled={running}
				class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				placeholder={placeholder}
			></textarea>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-xs text-slate-500 dark:text-slate-400">
					{#if balanceLoading}
						Checking credit balance…
					{:else if !credits}
						Credit balance unavailable.
					{:else if shortfall}
						{shortfall} <CreditAction {orgId} {projectId} needed={creditCost} />
					{:else}
						{tightestLimitText(credits) ?? `${credits.balance.toLocaleString()} credits remaining`} · {creditCost} per run
					{/if}
				</p>
				<button aria-busy={running} type="button" class="btn btn--primary text-sm" disabled={!canSubmit} onclick={runPrompt}>
					{running ? "Running…" : "Run prompt"}
				</button>
			</div>
		{/if}

		{#if error}
			<p class="text-sm text-danger">{error}</p>
		{/if}

		{#if result}
			<div class="rounded-md border border-slate-200 dark:border-gray-700 p-3 space-y-2">
				{#if result.promptProvenance}
					<p class="text-xs text-slate-500">{result.promptProvenance}</p>
				{/if}
				<p class="eyebrow">
					{result.status === "queued" || result.status === "running" ? waitingLabel : result.status}
				</p>
				<p class="text-sm text-slate-700 dark:text-slate-200">
					{result.displayName}
					<span class="font-mono text-xs text-slate-500">({result.inferenceId})</span>
				</p>
				{#if result.output?.text || result.output?.assets?.length}
					<GeneratedOutput text={result.output?.text} assets={result.output?.assets} />
				{/if}
				{#if result.output?.error}
					<p class="text-sm text-danger whitespace-pre-wrap">{result.output.error}</p>
				{/if}
				{#if result.status === "failed" || result.status === "cancelled"}
					<p class="text-sm text-slate-600 dark:text-slate-300">
						{result.errorMessage ?? "The prompt did not finish."}
						{#if result.creditsCharged > 0}
							The credit was refunded.
						{/if}
					</p>
				{/if}
				{#if result.output?.latencyMs != null || result.output?.usage || result.output?.tokenCount != null}
					<ResponseUsage
						latencyMs={result.output?.latencyMs}
						usage={result.output?.usage}
						tokenCount={result.output?.tokenCount}
					/>
				{/if}
			</div>
		{/if}
	</div>
</section>
