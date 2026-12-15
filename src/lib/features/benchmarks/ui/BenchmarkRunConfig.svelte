<script lang="ts">
	import FieldHelp from "../../../../components/find/FieldHelp.svelte";

	interface RunConfig {
		runsPerSample: number;
		temperature?: number;
		seed?: number;
		concurrency?: number;
		budget?: { maxCostUsd?: number; maxTokens?: number };
		timeoutSeconds?: number;
		maxRetries?: number;
		parameters?: Record<string, unknown>;
	}

	interface Props {
		config?: RunConfig;
		parametersText?: string;
		disabled?: boolean;
		onchange: (config: RunConfig) => void;
	}

	let { config = $bindable<RunConfig>({ runsPerSample: 1 }), parametersText = $bindable(), disabled = false, onchange }: Props = $props();
	const displayedParametersText = $derived(
		parametersText ?? (Object.keys(config.parameters ?? {}).length ? JSON.stringify(config.parameters, null, 2) : ""),
	);
	const parsedParameters = $derived(parseParameters(displayedParametersText));

	function numberValue(value: string): number | undefined {
		if (!value.trim()) return undefined;
		const number = Number(value);
		return Number.isFinite(number) ? number : undefined;
	}

	function update(patch: Partial<RunConfig>) {
		config = { ...config, ...patch };
		onchange(config);
	}

	function parseParameters(value: string): { parameters?: Record<string, unknown>; error?: string } {
		if (!value.trim()) return {};
		try {
			const parsed = JSON.parse(value);
			if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
				throw new Error("Parameters must be a JSON object.");
			}
			return { parameters: parsed as Record<string, unknown> };
		} catch (error) {
			return { error: error instanceof Error ? error.message : "Invalid JSON." };
		}
	}

	function updateParameters(value: string) {
		parametersText = value;
		if (!parsedParameters.error) update({ parameters: parsedParameters.parameters });
	}

	function inputValue(event: Event): string {
		return (event.currentTarget as HTMLInputElement).value;
	}
</script>

<fieldset class="space-y-4" {disabled}>
	<legend class="text-sm font-medium text-slate-900 dark:text-white">Run controls</legend>
	<p class="text-xs text-slate-500 dark:text-slate-400">
		Sampling changes the answers you score. Limits cap how hard the run is allowed to work. Each
		help icon explains when to change that control and which value a blank field keeps.
	</p>

	<div class="space-y-2">
		<p class="text-xs font-medium text-slate-700 dark:text-slate-300">Sampling</p>
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-repetitions" class="form-label text-xs">Repetitions</label>
					<FieldHelp
						id="run-help-repetitions"
						label="Repetitions"
						used="Starts at 1, and stays between 1 and 10. Model calls and credits are models × samples × this number."
						why="Send every sample to each model more than once when answers vary. 1 is a first comparison. 3 or more shows whether a score holds up across replies."
					/>
				</div>
				<input
					id="run-repetitions"
					class="form-input text-sm"
					type="number"
					min="1"
					max="10"
					value={config.runsPerSample}
					onchange={(event) =>
						update({
							runsPerSample: Math.max(1, Math.min(10, Number(inputValue(event)) || 1)),
						})}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-temperature" class="form-label text-xs">Temperature</label>
					<FieldHelp
						id="run-help-temperature"
						label="Temperature"
						used="Blank leaves temperature unset, so the provider uses its own default, often 1. You can set 0–2."
						why="Use 0 to 0.3 when a sample has a right answer, such as a label or an extraction, so the score reflects the model. Use a higher value when you are measuring variety, such as creative writing."
					/>
				</div>
				<input
					id="run-temperature"
					class="form-input text-sm"
					type="number"
					min="0"
					max="2"
					step="0.1"
					placeholder="Provider default"
					value={config.temperature ?? ""}
					onchange={(event) => update({ temperature: numberValue(inputValue(event)) })}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-seed" class="form-label text-xs">Seed</label>
					<FieldHelp
						id="run-help-seed"
						label="Seed"
						used="Blank leaves the seed unset, so each call is sampled on its own. A whole number is saved on the run as the sampling seed."
						why="Set a seed when you will rerun this benchmark and want a score change to come from the model or the dataset."
					/>
				</div>
				<input
					id="run-seed"
					class="form-input text-sm"
					type="number"
					step="1"
					placeholder="None"
					value={config.seed ?? ""}
					onchange={(event) => update({ seed: numberValue(inputValue(event)) })}
				/>
			</div>
		</div>
	</div>

	<div class="space-y-2">
		<p class="text-xs font-medium text-slate-700 dark:text-slate-300">Limits</p>
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-concurrency" class="form-label text-xs">Concurrency</label>
					<FieldHelp
						id="run-help-concurrency"
						label="Concurrency"
						used="Blank runs up to 8 samples at a time. A number from 1 to 100 is saved on the run as the requested limit."
						why="Lower it when a provider is rate-limiting the run. Raise it when a large dataset is waiting on the network and you want it to finish sooner."
					/>
				</div>
				<input
					id="run-concurrency"
					class="form-input text-sm"
					type="number"
					min="1"
					max="100"
					placeholder="8"
					value={config.concurrency ?? ""}
					onchange={(event) => update({ concurrency: numberValue(inputValue(event)) })}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-timeout" class="form-label text-xs">Timeout (seconds)</label>
					<FieldHelp
						id="run-help-timeout"
						label="Timeout (seconds)"
						used="Blank waits up to 60 seconds for each model call. A number of seconds is saved on the run as the requested timeout."
						why="Shorten it when a hung call should fail fast so the rest of the dataset can continue. Lengthen it for long prompts or slow models."
					/>
				</div>
				<input
					id="run-timeout"
					class="form-input text-sm"
					type="number"
					min="1"
					placeholder="60"
					value={config.timeoutSeconds ?? ""}
					onchange={(event) => update({ timeoutSeconds: numberValue(inputValue(event)) })}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-retries" class="form-label text-xs">Retries</label>
					<FieldHelp
						id="run-help-retries"
						label="Retries"
						used="Blank uses 2 retries: the first try, then up to 2 more. You can set 0–10."
						why="Keep retries when a timeout, rate limit, or provider error should be tried again before that sample fails. Set 0 when the first failure should count."
					/>
				</div>
				<input
					id="run-retries"
					class="form-input text-sm"
					type="number"
					min="0"
					max="10"
					placeholder="2"
					value={config.maxRetries ?? ""}
					onchange={(event) => update({ maxRetries: numberValue(inputValue(event)) })}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-max-cost" class="form-label text-xs">Max cost (USD)</label>
					<FieldHelp
						id="run-help-max-cost"
						label="Max cost (USD)"
						used="Blank leaves cost uncapped. The amount you enter fails a sample after its calls pass that many dollars."
						why="Set a cap when samples call tools and can keep spending. A single reply is checked after it returns, so that one call can finish slightly over the cap."
					/>
				</div>
				<input
					id="run-max-cost"
					class="form-input text-sm"
					type="number"
					min="0.01"
					step="0.01"
					placeholder="No cap"
					value={config.budget?.maxCostUsd ?? ""}
					onchange={(event) =>
						update({
							budget: { ...config.budget, maxCostUsd: numberValue(inputValue(event)) },
						})}
				/>
			</div>
			<div class="form-group">
				<div class="flex items-center gap-1">
					<label for="run-max-tokens" class="form-label text-xs">Max tokens</label>
					<FieldHelp
						id="run-help-max-tokens"
						label="Max tokens"
						used="Blank leaves tokens uncapped. The number fails a sample after its replies pass that many tokens. To cap one reply, set max_tokens under Provider parameters."
						why="Use this to stop a sample that keeps generating or calling tools past a token budget."
					/>
				</div>
				<input
					id="run-max-tokens"
					class="form-input text-sm"
					type="number"
					min="1"
					placeholder="No cap"
					value={config.budget?.maxTokens ?? ""}
					onchange={(event) =>
						update({
							budget: { ...config.budget, maxTokens: numberValue(inputValue(event)) },
						})}
				/>
			</div>
		</div>
	</div>

	<div class="form-group block">
		<div class="flex items-center gap-1">
			<label for="run-parameters" class="form-label text-xs">Provider parameters (JSON object)</label>
			<FieldHelp
				id="run-help-parameters"
				label="Provider parameters"
				used="Blank sends no extra parameters. max_tokens in this object caps each reply. Anthropic uses 1024 when max_tokens is omitted. Temperature and Seed override those same keys in this object."
				why="Use this for model API options that do not have a field above. The usual one is max_tokens, so answers stay short enough to score."
			/>
		</div>
		<textarea
			id="run-parameters"
			class="form-input font-mono text-xs"
			rows="3"
			placeholder={'{"max_tokens": 512}'}
			value={displayedParametersText}
			oninput={(event) => updateParameters((event.currentTarget as HTMLTextAreaElement).value)}
		></textarea>
		{#if parsedParameters.error}<span class="text-xs text-danger">{parsedParameters.error}</span>{/if}
	</div>
</fieldset>
