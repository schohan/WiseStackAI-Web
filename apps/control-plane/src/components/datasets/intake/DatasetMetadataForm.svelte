<script lang="ts">
	import type { DatasetScope, Team } from "./types";

	interface Props {
		name: string;
		description: string;
		scope: DatasetScope;
		selectedTeamId: string;
		teams: Team[];
		allowOrgScope?: boolean;
		allowEvaluationScope?: boolean;
		evaluationId?: string;
		onNameChange: (v: string) => void;
		onDescriptionChange: (v: string) => void;
		onScopeChange: (v: DatasetScope) => void;
		onTeamChange: (v: string) => void;
	}

	let {
		name,
		description,
		scope,
		selectedTeamId,
		teams,
		allowOrgScope = false,
		allowEvaluationScope = false,
		evaluationId,
		onNameChange,
		onDescriptionChange,
		onScopeChange,
		onTeamChange,
	}: Props = $props();

	const showScopePicker = $derived(allowOrgScope || allowEvaluationScope);
</script>

<div class="card p-5 space-y-4">
	<div>
		<label for="dataset-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
			Dataset Name <span class="text-danger">*</span>
		</label>
		<input
			id="dataset-name"
			type="text"
			class="form-input w-full"
			value={name}
			oninput={(e) => onNameChange((e.currentTarget as HTMLInputElement).value)}
			placeholder="e.g., Customer Support QA Pairs"
		/>
	</div>

	<div>
		<label for="dataset-desc" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
			Description
		</label>
		<textarea
			id="dataset-desc"
			class="form-input w-full"
			rows="2"
			value={description}
			oninput={(e) => onDescriptionChange((e.currentTarget as HTMLTextAreaElement).value)}
			placeholder="Optional description of this dataset"
		></textarea>
	</div>

	{#if showScopePicker}
		<fieldset>
			<legend class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Visibility</legend>
			<div class="space-y-2">
				{#if allowOrgScope}
					<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
						<input
							type="radio"
							name="dataset-scope"
							value="org"
							checked={scope === "org"}
							onchange={() => onScopeChange("org")}
							class="mt-0.5"
						/>
						<span>
							<span class="font-medium">Organization</span>
							<span class="block text-xs text-slate-500 dark:text-slate-400">
								Reusable across all teams in this org
							</span>
						</span>
					</label>
				{/if}
				<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
					<input
						type="radio"
						name="dataset-scope"
						value="team"
						checked={scope === "team"}
						onchange={() => onScopeChange("team")}
						class="mt-0.5"
					/>
					<span>
						<span class="font-medium">Team</span>
						<span class="block text-xs text-slate-500 dark:text-slate-400">
							Shared with members of the selected team
						</span>
					</span>
				</label>
				{#if allowEvaluationScope && evaluationId}
					<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
						<input
							type="radio"
							name="dataset-scope"
							value="evaluation"
							checked={scope === "evaluation"}
							onchange={() => onScopeChange("evaluation")}
							class="mt-0.5"
						/>
						<span>
							<span class="font-medium">This evaluation only</span>
							<span class="block text-xs text-slate-500 dark:text-slate-400">
								Visible only for the current evaluation run
							</span>
						</span>
					</label>
				{/if}
			</div>
		</fieldset>
	{/if}

	{#if scope !== "org"}
		<div>
			<label for="dataset-team" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
				Team <span class="text-danger">*</span>
			</label>
			<select
				id="dataset-team"
				class="form-input w-full"
				value={selectedTeamId}
				onchange={(e) => onTeamChange((e.currentTarget as HTMLSelectElement).value)}
			>
				{#each teams as team (team._id)}
					<option value={team._id}>{team.name}</option>
				{/each}
			</select>
		</div>
	{/if}
</div>
