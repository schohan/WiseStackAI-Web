<script lang="ts">
	/**
	 * What a good answer does, as pass/fail criteria every case is judged against.
	 * The user can describe a good answer in plain words and have the platform model draft the list.
	 */
	import { onDestroy } from "svelte";
	import { DATASET_CRITERIA_MAX, DATASET_CRITERION_MAX_CHARS, type DatasetTaskType } from "../../lib/dataset-task-types";

	interface Props {
		orgId: string;
		/** Drafting runs as a job in this project. Without it, criteria are typed by hand only. */
		projectId?: string;
		taskType: DatasetTaskType | null;
		criteria: string[];
		onchange: (criteria: string[]) => void;
		disabled?: boolean;
	}

	let { orgId, projectId, taskType, criteria, onchange, disabled = false }: Props = $props();

	const DRAFT_POLL_MS = 1000;
	const DRAFT_TIMEOUT_MS = 120_000;

	let description = $state("");
	let drafting = $state(false);
	let draftError = $state<string | null>(null);
	let stopped = false;
	onDestroy(() => {
		stopped = true;
	});

	const canDraft = $derived(Boolean(projectId) && description.trim().length >= 10 && !drafting && !disabled);

	function update(index: number, value: string) {
		onchange(criteria.map((item, i) => (i === index ? value : item)));
	}

	function remove(index: number) {
		onchange(criteria.filter((_, i) => i !== index));
	}

	function add() {
		onchange([...criteria, ""]);
	}

	async function json<T>(res: Response, fallback: string): Promise<T> {
		const data = (await res.json().catch(() => ({}))) as T & { error?: string };
		if (!res.ok) throw new Error(data.error ?? fallback);
		return data;
	}

	async function draft() {
		if (!canDraft) return;
		drafting = true;
		draftError = null;
		try {
			const started = await json<{ jobId: string }>(
				await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						mode: "draft_criteria",
						projectId,
						criteriaDescription: description.trim(),
						...(taskType ? { taskType } : {}),
					}),
				}),
				"Could not start drafting",
			);
			const deadline = Date.now() + DRAFT_TIMEOUT_MS;
			while (!stopped) {
				const job = await json<{ status: string; draftCriteria?: string[]; errorMessage?: string }>(
					await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${started.jobId}`),
					"Could not check the draft",
				);
				if (job.status === "ready_for_review") {
					onchange(job.draftCriteria ?? []);
					return;
				}
				if (job.status === "failed" || job.status === "cancelled") {
					throw new Error(job.errorMessage ?? "Drafting failed. Try again, or write the criteria yourself.");
				}
				if (Date.now() > deadline) throw new Error("Drafting is taking too long. Try again, or write the criteria yourself.");
				await new Promise((resolve) => setTimeout(resolve, DRAFT_POLL_MS));
			}
		} catch (err) {
			draftError = err instanceof Error ? err.message : "Drafting failed";
		} finally {
			drafting = false;
		}
	}
</script>

<section class="space-y-3" aria-labelledby="criteria-title">
	<div>
		<h3 id="criteria-title" class="text-sm font-medium text-slate-900 dark:text-white">What a good answer does</h3>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			Every answer is checked against each line, and models are ranked by how many they meet. A case can add its own in its rubric.
		</p>
	</div>

	{#if projectId && !disabled}
		<div class="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-gray-700">
			<label for="criteria-description" class="block text-sm text-slate-700 dark:text-slate-300">
				Describe a good answer in your own words, and we'll draft the list
			</label>
			<textarea
				id="criteria-description"
				class="form-input w-full text-sm"
				rows="3"
				maxlength="2000"
				placeholder="e.g. A useful vendor report compares at least three options on price and security, cites a source for every number, and ends with a clear recommendation."
				bind:value={description}
			></textarea>
			<div class="flex flex-wrap items-center gap-3">
				<button type="button" class="btn btn--secondary text-sm" disabled={!canDraft} onclick={draft}>
					{drafting ? "Drafting…" : criteria.length > 0 ? "Draft again (replaces the list)" : "Draft criteria"}
				</button>
				{#if draftError}<span role="alert" class="text-sm text-danger">{draftError}</span>{/if}
			</div>
		</div>
	{/if}

	{#if criteria.length === 0}
		<p class="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600 dark:border-gray-700 dark:text-slate-300">
			No criteria yet. Draft them from a description, or add them one by one.
		</p>
	{:else}
		<ol class="space-y-2">
			{#each criteria as criterion, index (index)}
				<li class="flex items-start gap-2">
					<label class="sr-only" for="criterion-{index}">Criterion {index + 1}</label>
					<input
						id="criterion-{index}"
						class="form-input min-w-0 flex-1 text-sm"
						placeholder="e.g. Cites a source for every price"
						maxlength={DATASET_CRITERION_MAX_CHARS}
						value={criterion}
						{disabled}
						oninput={(event) => update(index, event.currentTarget.value)}
					/>
					<button
						type="button"
						class="btn btn--ghost min-h-10 px-2 text-sm"
						{disabled}
						aria-label="Remove criterion {index + 1}"
						onclick={() => remove(index)}
					>Remove</button>
				</li>
			{/each}
		</ol>
	{/if}

	{#if !disabled && criteria.length < DATASET_CRITERIA_MAX}
		<button type="button" class="btn btn--ghost text-sm" onclick={add}>Add criterion</button>
	{/if}
</section>
