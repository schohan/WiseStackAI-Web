<script lang="ts">
	/** The settings few runs need to change. Each is checked as it is typed; only a valid value reaches `config`. */
	import { onDestroy } from "svelte";
	import HelpButton from "../../../../components/shared/HelpButton.svelte";
	import {
		MAX_CONCURRENCY,
		readRunControls,
		runControlLabel,
		runControlProblem,
		withRunControl,
		type RunControlId,
		type RunControls,
	} from "../workflows/runs/run-controls";

	interface Props {
		config: RunControls;
		disabled?: boolean;
		onchange: (config: RunControls) => void;
		/** The settings that can't be used as typed, by id. */
		onproblems: (problems: Partial<Record<RunControlId, string>>) => void;
	}

	let { config, disabled = false, onchange, onproblems }: Props = $props();

	const GROUPS: Array<{ title: string; note?: string; fields: Array<{ id: RunControlId; blank: string; used: string; why: string }> }> = [
		{
			title: "Answers",
			fields: [
				{ id: "runsPerSample", blank: "1", used: "1 to 10. Every answer costs credits, so 3 costs three times as much as 1.", why: "Ask more than once when answers vary. 3 or more shows whether a score holds up." },
				{ id: "temperature", blank: "Provider's default", used: "Blank uses the provider's own, often 1. You can set 0 to 2.", why: "Use 0 to 0.3 when a case has one right answer, such as a label. Go higher to test variety, such as creative writing." },
				{ id: "seed", blank: "None", used: "Blank sends none. Sent to providers that take one; Anthropic doesn't.", why: "Set one when you will run this again and want a change in score to come from the model or the dataset." },
				{ id: "maxReplyTokens", blank: "Provider's default", used: "In tokens, about three quarters of a word each. Blank uses the provider's default; Anthropic stops at 1,024.", why: "Raise it when answers are cut off. Lower it to keep them short." },
			],
		},
		{
			title: "Running",
			fields: [
				{ id: "concurrency", blank: String(MAX_CONCURRENCY), used: `1 to ${MAX_CONCURRENCY}. Blank uses ${MAX_CONCURRENCY}, the fastest.`, why: "Lower it when a provider limits how many requests you can send." },
				{ id: "timeoutSeconds", blank: "Provider's default", used: "In seconds, for each answer from the models you compare.", why: "Shorten it so a stuck call fails sooner. Lengthen it for long prompts or slow models." },
				{ id: "maxRetries", blank: "2", used: "0 to 10. Blank tries twice more after a failure.", why: "Set 0 when the first failure should count against the model." },
			],
		},
		{
			title: "Stop an answer after",
			note: "For cases where a model calls tools and can keep going. These apply to one answer, not the whole run.",
			fields: [
				{ id: "maxCostUsd", blank: "No limit", used: "In US dollars, per answer. An answer that goes over counts as failed.", why: "Set it when an answer can call tools many times." },
				{ id: "maxTokens", blank: "No limit", used: "Per answer, counting every step it takes. An answer that goes over counts as failed.", why: "Use it to stop an answer that keeps generating or calling tools." },
			],
		},
	];

	/** What is being typed, kept as typed until it can be used. */
	let typed = $state<Partial<Record<RunControlId, string>>>({});
	const saved = $derived(readRunControls(config));

	function read(text: string): number | undefined {
		return text.trim() ? Number(text) : undefined;
	}

	const problems = $derived.by(() => {
		const found: Partial<Record<RunControlId, string>> = {};
		for (const group of GROUPS) {
			for (const { id } of group.fields) {
				const text = typed[id];
				const problem = runControlProblem(id, text === undefined ? saved[id] : read(text));
				if (problem) found[id] = problem;
			}
		}
		return found;
	});

	$effect(() => onproblems(problems));
	onDestroy(() => onproblems({}));

	function type(id: RunControlId, text: string) {
		typed[id] = text;
		const value = read(text);
		if (!runControlProblem(id, value)) onchange(withRunControl(config, id, value));
	}

	function leave(id: RunControlId) {
		if (!problems[id]) delete typed[id];
	}
</script>

<div class="space-y-5">
	{#each GROUPS as group (group.title)}
		<fieldset class="space-y-2" {disabled}>
			<legend class="eyebrow">{group.title}</legend>
			{#if group.note}<p class="text-xs text-ink-subtle">{group.note}</p>{/if}
			<div class="grid gap-3 sm:grid-cols-2">
				{#each group.fields as field (field.id)}
					<div>
						<div class="mb-1 flex items-center gap-1">
							<label for="run-{field.id}" class="form-label">{runControlLabel(field.id)}</label>
							<HelpButton
								compact
								label="Help for {runControlLabel(field.id)}"
								topic={{
									title: runControlLabel(field.id),
									purpose: field.why,
									sections: [{ title: "What to enter", items: [{ text: field.used }] }],
								}}
							/>
						</div>
						<input
							id="run-{field.id}"
							class="form-input"
							type="text"
							inputmode="decimal"
							placeholder={field.blank}
							value={typed[field.id] ?? saved[field.id] ?? ""}
							aria-invalid={problems[field.id] ? "true" : undefined}
							aria-describedby={problems[field.id] ? `run-${field.id}-error` : undefined}
							oninput={(event) => type(field.id, event.currentTarget.value)}
							onblur={() => leave(field.id)}
						/>
						{#if problems[field.id]}<p id="run-{field.id}-error" class="text-error mt-1">{problems[field.id]}</p>{/if}
					</div>
				{/each}
			</div>
		</fieldset>
	{/each}
</div>
