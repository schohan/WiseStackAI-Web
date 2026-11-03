<script lang="ts">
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
		disabled?: boolean;
		onchange: (config: RunConfig) => void;
	}

	let { config = $bindable<RunConfig>({ runsPerSample: 1 }), disabled = false, onchange }: Props = $props();
	let parametersText = $state(
		Object.keys(config.parameters ?? {}).length ? JSON.stringify(config.parameters, null, 2) : "",
	);
	let parameterError = $state<string | null>(null);

	function numberValue(value: string): number | undefined {
		if (!value.trim()) return undefined;
		const number = Number(value);
		return Number.isFinite(number) ? number : undefined;
	}

	function update(patch: Partial<RunConfig>) {
		config = { ...config, ...patch };
		onchange(config);
	}

	function updateParameters(value: string) {
		parametersText = value;
		if (!value.trim()) {
			parameterError = null;
			update({ parameters: undefined });
			return;
		}
		try {
			const parsed = JSON.parse(value);
			if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
				throw new Error("Parameters must be a JSON object.");
			}
			parameterError = null;
			update({ parameters: parsed as Record<string, unknown> });
		} catch (error) {
			parameterError = error instanceof Error ? error.message : "Invalid JSON.";
		}
	}
</script>

<fieldset class="space-y-4" disabled={disabled}>
	<legend class="text-sm font-medium text-slate-900 dark:text-white">Run controls</legend>
	<div class="grid gap-3 sm:grid-cols-2">
		<label class="form-group">
			<span class="form-label text-xs">Repetitions</span>
			<input class="form-input text-sm" type="number" min="1" max="10" value={config.runsPerSample} onchange={(e) => update({ runsPerSample: Math.max(1, Math.min(10, Number((e.currentTarget as HTMLInputElement).value) || 1)) })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Temperature</span>
			<input class="form-input text-sm" type="number" min="0" max="2" step="0.1" value={config.temperature ?? ""} onchange={(e) => update({ temperature: numberValue((e.currentTarget as HTMLInputElement).value) })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Seed</span>
			<input class="form-input text-sm" type="number" step="1" value={config.seed ?? ""} onchange={(e) => update({ seed: numberValue((e.currentTarget as HTMLInputElement).value) })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Concurrency</span>
			<input class="form-input text-sm" type="number" min="1" max="100" value={config.concurrency ?? ""} onchange={(e) => update({ concurrency: numberValue((e.currentTarget as HTMLInputElement).value) })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Timeout (seconds)</span>
			<input class="form-input text-sm" type="number" min="1" value={config.timeoutSeconds ?? ""} onchange={(e) => update({ timeoutSeconds: numberValue((e.currentTarget as HTMLInputElement).value) })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Retries</span>
			<input class="form-input text-sm" type="number" min="0" max="10" placeholder="2" value={config.maxRetries ?? ""} onchange={(e) => update({ maxRetries: numberValue((e.currentTarget as HTMLInputElement).value) })} />
			<span class="text-xs text-slate-500">Blank uses 2 retries.</span>
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Max cost (USD)</span>
			<input class="form-input text-sm" type="number" min="0.01" step="0.01" value={config.budget?.maxCostUsd ?? ""} onchange={(e) => update({ budget: { ...config.budget, maxCostUsd: numberValue((e.currentTarget as HTMLInputElement).value) } })} />
		</label>
		<label class="form-group">
			<span class="form-label text-xs">Max tokens</span>
			<input class="form-input text-sm" type="number" min="1" value={config.budget?.maxTokens ?? ""} onchange={(e) => update({ budget: { ...config.budget, maxTokens: numberValue((e.currentTarget as HTMLInputElement).value) } })} />
		</label>
	</div>
	<label class="form-group block">
		<span class="form-label text-xs">Provider parameters (JSON object)</span>
		<textarea class="form-input font-mono text-xs" rows="3" placeholder="&#123;&quot;max_tokens&quot;: 512&#125;" value={parametersText} oninput={(e) => updateParameters((e.currentTarget as HTMLTextAreaElement).value)}></textarea>
		{#if parameterError}<span class="text-xs text-danger">{parameterError}</span>{/if}
	</label>
</fieldset>
