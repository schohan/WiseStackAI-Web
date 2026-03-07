<script lang="ts">
	interface Team {
		_id: string;
		name: string;
	}

	interface PresetRequirements {
		taskType: string;
		minPerformance?: Record<string, number | undefined>;
		maxLatency?: { p50?: number; p95?: number; p99?: number };
		maxBudget?: { monthlyUsd?: number; perRequestUsd?: number };
		compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean; dataResidency?: string[] };
		providers?: { preferred?: string[]; excluded?: string[] };
		deployment?: { type?: string; regions?: string[] };
		minContextWindow?: number;
	}

	interface Preset {
		_id: string;
		organizationId: string;
		teamId: string | null;
		name: string;
		description?: string;
		requirements: PresetRequirements;
		visibility: "private" | "team" | "org";
	}

	interface Props {
		orgId: string;
		orgName: string | undefined;
		teams: Team[];
		preset?: Preset | null;
		onsave: () => void;
		oncancel: () => void;
	}

	let { orgId, orgName, teams, preset = null, onsave, oncancel }: Props = $props();

	const TASK_TYPES = [
		"chat", "code", "embedding", "vision", "summarization",
		"classification", "extraction", "translation", "reasoning", "multimodal",
	];

	const DEPLOYMENT_TYPES = ["api", "on-prem", "cloud-marketplace"];

	// svelte-ignore state_referenced_locally
	const initial = {
		name: preset?.name ?? "",
		description: preset?.description ?? "",
		teamId: preset?.teamId ?? "",
		visibility: (preset?.visibility ?? "org") as "private" | "team" | "org",
		taskType: preset?.requirements.taskType ?? "chat",
		mmlu: preset?.requirements.minPerformance?.mmlu?.toString() ?? "",
		humanEval: preset?.requirements.minPerformance?.humanEval?.toString() ?? "",
		perRequestUsd: preset?.requirements.maxBudget?.perRequestUsd?.toString() ?? "",
		monthlyUsd: preset?.requirements.maxBudget?.monthlyUsd?.toString() ?? "",
		hipaa: preset?.requirements.compliance?.hipaa ?? false,
		gdpr: preset?.requirements.compliance?.gdpr ?? false,
		soc2: preset?.requirements.compliance?.soc2 ?? false,
		preferredProviders: preset?.requirements.providers?.preferred?.join(", ") ?? "",
		excludedProviders: preset?.requirements.providers?.excluded?.join(", ") ?? "",
		deploymentType: preset?.requirements.deployment?.type ?? "",
		deploymentRegions: preset?.requirements.deployment?.regions?.join(", ") ?? "",
		minContextWindow: preset?.requirements.minContextWindow?.toString() ?? "",
	};

	// Form state
	let name = $state(initial.name);
	let description = $state(initial.description);
	let selectedTeamId = $state(initial.teamId);
	let visibility = $state<"private" | "team" | "org">(initial.visibility);
	let taskType = $state(initial.taskType);

	let mmlu = $state<string>(initial.mmlu);
	let humanEval = $state<string>(initial.humanEval);

	let perRequestUsd = $state<string>(initial.perRequestUsd);
	let monthlyUsd = $state<string>(initial.monthlyUsd);

	let hipaa = $state(initial.hipaa);
	let gdpr = $state(initial.gdpr);
	let soc2 = $state(initial.soc2);

	let preferredProviders = $state(initial.preferredProviders);
	let excludedProviders = $state(initial.excludedProviders);

	let deploymentType = $state(initial.deploymentType);
	let deploymentRegions = $state(initial.deploymentRegions);

	let minContextWindow = $state<string>(initial.minContextWindow);

	// UI state
	let saving = $state(false);
	let formError = $state<string | null>(null);
	let matchCount = $state<number | null>(null);
	let matchLoading = $state(false);

	let isEditing = $derived(preset !== null);

	function buildRequirements(): PresetRequirements {
		const req: PresetRequirements = { taskType };

		const minPerformance: Record<string, number | undefined> = {};
		if (mmlu) minPerformance.mmlu = parseFloat(mmlu);
		if (humanEval) minPerformance.humanEval = parseFloat(humanEval);
		if (Object.keys(minPerformance).length > 0) req.minPerformance = minPerformance;

		const maxBudget: { monthlyUsd?: number; perRequestUsd?: number } = {};
		if (perRequestUsd) maxBudget.perRequestUsd = parseFloat(perRequestUsd);
		if (monthlyUsd) maxBudget.monthlyUsd = parseFloat(monthlyUsd);
		if (Object.keys(maxBudget).length > 0) req.maxBudget = maxBudget;

		const compliance: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean } = {};
		if (hipaa) compliance.hipaa = true;
		if (gdpr) compliance.gdpr = true;
		if (soc2) compliance.soc2 = true;
		if (Object.keys(compliance).length > 0) req.compliance = compliance;

		const providers: { preferred?: string[]; excluded?: string[] } = {};
		if (preferredProviders.trim()) {
			providers.preferred = preferredProviders.split(",").map((s) => s.trim()).filter(Boolean);
		}
		if (excludedProviders.trim()) {
			providers.excluded = excludedProviders.split(",").map((s) => s.trim()).filter(Boolean);
		}
		if (Object.keys(providers).length > 0) req.providers = providers;

		const deployment: { type?: string; regions?: string[] } = {};
		if (deploymentType) deployment.type = deploymentType;
		if (deploymentRegions.trim()) {
			deployment.regions = deploymentRegions.split(",").map((s) => s.trim()).filter(Boolean);
		}
		if (Object.keys(deployment).length > 0) req.deployment = deployment;

		if (minContextWindow) req.minContextWindow = parseInt(minContextWindow, 10);

		return req;
	}

	async function handleSubmit() {
		if (!name.trim()) {
			formError = "Preset name is required";
			return;
		}

		saving = true;
		formError = null;

		try {
			const requirements = buildRequirements();

			if (isEditing && preset) {
				const body: Record<string, unknown> = {
					name: name.trim(),
					description: description.trim() || undefined,
					requirements,
					visibility,
					teamId: visibility === "team" ? (selectedTeamId?.trim() || null) : null,
				};
				const res = await fetch(`/api/orgs/${orgId}/presets/${preset._id}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				});
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as Record<string, string>;
					throw new Error(data.error ?? "Failed to update preset");
				}
			} else {
				const body: Record<string, unknown> = {
					name: name.trim(),
					description: description.trim() || undefined,
					requirements,
					visibility,
				};
				if (visibility === "team" && selectedTeamId && selectedTeamId.trim() !== "") {
					body.teamId = selectedTeamId;
				}
				const res = await fetch(`/api/orgs/${orgId}/presets`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				});
				if (!res.ok) {
					const data = (await res.json().catch(() => ({}))) as Record<string, string>;
					throw new Error(data.error ?? "Failed to create preset");
				}
			}

			onsave();
		} catch (err) {
			formError = err instanceof Error ? err.message : "Failed to save preset";
		} finally {
			saving = false;
		}
	}

	async function previewMatchCount() {
		matchLoading = true;
		try {
			if (isEditing && preset) {
				const res = await fetch(`/api/orgs/${orgId}/presets/${preset._id}/match`);
				if (res.ok) {
					const data = (await res.json()) as { matches: unknown[] };
					matchCount = data.matches.length;
				}
			} else {
				matchCount = null;
			}
		} catch {
			matchCount = null;
		} finally {
			matchLoading = false;
		}
	}

	$effect(() => {
		if (isEditing && preset) {
			previewMatchCount();
		}
	});

	// Clear team selection when visibility is not team (field is hidden)
	$effect(() => {
		if (visibility !== "team") {
			selectedTeamId = "";
		}
	});
</script>

<div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<!-- Header -->
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
				{isEditing ? "Edit Preset" : "Create Preset"}
			</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				Define your requirements to get matched with the best models.
			</p>
		</div>
		{#if matchCount !== null}
			<div class="text-right">
				<div class="text-2xl font-bold text-brand-600">{matchCount}</div>
				<div class="text-xs text-slate-500 dark:text-slate-400">matching models</div>
			</div>
		{/if}
	</div>

	<!-- Error -->
	{#if formError}
		<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
			<p class="text-sm text-red-800 dark:text-red-200">{formError}</p>
		</div>
	{/if}

	<form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
		<!-- Basic Info -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Basic Information</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="sm:col-span-2">
					<label for="preset-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Name <span class="text-danger">*</span>
					</label>
					<input
						id="preset-name"
						type="text"
						class="form-input w-full"
						bind:value={name}
						placeholder='e.g. "Customer Support Chatbot — HIPAA"'
						required
					/>
				</div>
				<div class="sm:col-span-2">
					<label for="preset-description" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Description
					</label>
					<textarea
						id="preset-description"
						class="form-input w-full"
						rows="2"
						bind:value={description}
						placeholder="Optional description of this preset's purpose"
					></textarea>
				</div>
				<div>
					<label for="preset-visibility" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Visibility
					</label>
					<select id="preset-visibility" class="form-input w-full" bind:value={visibility}>
						<option value="private">Private</option>
						<option value="team">Team only</option>
						<option value="org">Org-wide</option>
					</select>
				</div>
				{#if visibility === "team"}
					<div>
						<label for="preset-team" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
							Team
						</label>
						<select id="preset-team" class="form-input w-full" bind:value={selectedTeamId}>
							<option value="">{orgName ?? "Organization"}</option>
							{#each teams as team (team._id)}
								<option value={team._id}>{team.name}</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>
		</div>

		<!-- Task Type -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Task Type</h2>
			<div class="flex flex-wrap gap-2">
				{#each TASK_TYPES as type}
					<button
						type="button"
						class="px-3 py-1.5 rounded-md text-sm font-medium border transition-colors {taskType === type
							? 'bg-brand-600 text-white border-brand-600'
							: 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-gray-600 hover:border-brand-300'}"
						onclick={() => (taskType = type)}
					>
						{type.charAt(0).toUpperCase() + type.slice(1)}
					</button>
				{/each}
			</div>
		</div>

		<!-- Performance Requirements -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Performance Requirements</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label for="perf-mmlu" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Min MMLU Score
					</label>
					<input
						id="perf-mmlu"
						type="number"
						class="form-input w-full"
						bind:value={mmlu}
						placeholder="e.g. 70"
						min="0"
						max="100"
						step="0.1"
					/>
					<p class="text-xs text-slate-400 mt-1">0–100 scale</p>
				</div>
				<div>
					<label for="perf-humaneval" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Min HumanEval Score
					</label>
					<input
						id="perf-humaneval"
						type="number"
						class="form-input w-full"
						bind:value={humanEval}
						placeholder="e.g. 60"
						min="0"
						max="100"
						step="0.1"
					/>
					<p class="text-xs text-slate-400 mt-1">0–100 scale</p>
				</div>
				<div>
					<label for="perf-context" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Min Context Window
					</label>
					<input
						id="perf-context"
						type="number"
						class="form-input w-full"
						bind:value={minContextWindow}
						placeholder="e.g. 128000"
						min="0"
						step="1000"
					/>
					<p class="text-xs text-slate-400 mt-1">Token count</p>
				</div>
			</div>
		</div>

		<!-- Budget -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Budget Constraints</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label for="budget-request" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Max per Request (USD)
					</label>
					<input
						id="budget-request"
						type="number"
						class="form-input w-full"
						bind:value={perRequestUsd}
						placeholder="e.g. 0.05"
						min="0"
						step="0.001"
					/>
					<p class="text-xs text-slate-400 mt-1">Average cost per 1K tokens</p>
				</div>
				<div>
					<label for="budget-monthly" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Max Monthly (USD)
					</label>
					<input
						id="budget-monthly"
						type="number"
						class="form-input w-full"
						bind:value={monthlyUsd}
						placeholder="e.g. 500"
						min="0"
						step="1"
					/>
				</div>
			</div>
		</div>

		<!-- Compliance -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Compliance Requirements</h2>
			<div class="flex flex-wrap gap-4">
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="form-checkbox" bind:checked={hipaa} />
					<span class="text-sm text-slate-700 dark:text-slate-300">HIPAA</span>
				</label>
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="form-checkbox" bind:checked={gdpr} />
					<span class="text-sm text-slate-700 dark:text-slate-300">GDPR</span>
				</label>
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="form-checkbox" bind:checked={soc2} />
					<span class="text-sm text-slate-700 dark:text-slate-300">SOC 2</span>
				</label>
			</div>
		</div>

		<!-- Provider Preferences -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Provider Preferences</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label for="prov-preferred" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Preferred Providers
					</label>
					<input
						id="prov-preferred"
						type="text"
						class="form-input w-full"
						bind:value={preferredProviders}
						placeholder="e.g. openai, anthropic"
					/>
					<p class="text-xs text-slate-400 mt-1">Comma-separated provider slugs</p>
				</div>
				<div>
					<label for="prov-excluded" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Excluded Providers
					</label>
					<input
						id="prov-excluded"
						type="text"
						class="form-input w-full"
						bind:value={excludedProviders}
						placeholder="e.g. meta"
					/>
					<p class="text-xs text-slate-400 mt-1">Comma-separated provider slugs</p>
				</div>
			</div>
		</div>

		<!-- Deployment -->
		<div class="card p-5 mb-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-4">Deployment Constraints</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label for="deploy-type" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Deployment Type
					</label>
					<select id="deploy-type" class="form-input w-full" bind:value={deploymentType}>
						<option value="">Any</option>
						{#each DEPLOYMENT_TYPES as dt}
							<option value={dt}>{dt}</option>
						{/each}
					</select>
				</div>
				<div>
					<label for="deploy-regions" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
						Required Regions
					</label>
					<input
						id="deploy-regions"
						type="text"
						class="form-input w-full"
						bind:value={deploymentRegions}
						placeholder="e.g. us-east-1, eu-west-1"
					/>
					<p class="text-xs text-slate-400 mt-1">Comma-separated region codes</p>
				</div>
			</div>
		</div>

		<!-- Actions -->
		<div class="flex items-center justify-end gap-3 pt-2">
			<button type="button" class="btn btn--secondary" onclick={oncancel} disabled={saving}>
				Cancel
			</button>
			<button type="submit" class="btn btn--primary" disabled={saving}>
				{#if saving}
					Saving...
				{:else if isEditing}
					Update Preset
				{:else}
					Create Preset
				{/if}
			</button>
		</div>
	</form>
</div>
