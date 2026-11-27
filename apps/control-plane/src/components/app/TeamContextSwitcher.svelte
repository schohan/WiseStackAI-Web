<script lang="ts">
	interface Team {
		id: string;
		name: string;
	}

	interface Props {
		teams: Team[];
		activeTeamId?: string;
		orgName?: string;
	}

	let { teams, activeTeamId, orgName }: Props = $props();

	let switching = $state(false);

	async function selectTeam(teamId: string) {
		if (teamId === activeTeamId || switching) return;
		switching = true;
		try {
			const res = await fetch("/api/me/active-team", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ teamId }),
			});
			if (res.ok) window.location.reload();
		} finally {
			switching = false;
		}
	}
</script>

{#if teams.length > 0}
	<div class="hidden sm:flex items-center gap-2 text-sm border-l border-slate-200 dark:border-gray-700 pl-3 ml-1">
		{#if orgName}
			<span class="text-slate-500 dark:text-slate-400 truncate max-w-[8rem]" title={orgName}>{orgName}</span>
			<span class="text-slate-300 dark:text-gray-600" aria-hidden="true">/</span>
		{/if}
		<div class="relative">
			<label for="active-team-select" class="sr-only">Active team</label>
			<select
				id="active-team-select"
				class="form-input text-sm py-1 pl-2 pr-7 min-w-[7rem] max-w-[11rem] bg-slate-50 dark:bg-gray-800 border-slate-200 dark:border-gray-700"
				value={activeTeamId ?? ""}
				disabled={switching || teams.length === 0}
				onchange={(e) => selectTeam((e.currentTarget as HTMLSelectElement).value)}
			>
				{#if !activeTeamId}
					<option value="" disabled selected>Select team…</option>
				{/if}
				{#each teams as team (team.id)}
					<option value={team.id}>{team.name}</option>
				{/each}
			</select>
		</div>
	</div>
{/if}
