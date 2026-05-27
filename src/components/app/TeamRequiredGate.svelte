<script lang="ts">
	interface Team {
		id: string;
		name: string;
	}

	interface Props {
		teams: Team[];
		orgName?: string;
	}

	let { teams, orgName }: Props = $props();

	let selecting = $state(false);
	let error = $state<string | null>(null);

	async function selectTeam(teamId: string) {
		selecting = true;
		error = null;
		try {
			const res = await fetch("/api/me/active-team", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ teamId }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to select team");
			}
			window.location.reload();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to select team";
			selecting = false;
		}
	}
</script>

<div class="max-w-lg mx-auto px-4 py-16">
	<div class="card p-6 text-center">
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white mb-2">Choose a team</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mb-6">
			{#if orgName}
				Workspaces, datasets, evaluations, and decisions are scoped to a team within <strong>{orgName}</strong>.
			{:else}
				Select which team you are working in. All workflow data is created under that team.
			{/if}
		</p>

		{#if error}
			<p class="text-sm text-danger mb-4">{error}</p>
		{/if}

		<ul class="space-y-2 text-left">
			{#each teams as team (team.id)}
				<li>
					<button
						type="button"
						class="w-full rounded-lg border border-slate-200 dark:border-gray-700 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors disabled:opacity-50"
						disabled={selecting}
						onclick={() => selectTeam(team.id)}
					>
						<span class="text-sm font-medium text-slate-900 dark:text-white">{team.name}</span>
					</button>
				</li>
			{/each}
		</ul>

		{#if teams.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-4">
				No teams available. Ask your org admin to add you to a team.
			</p>
		{/if}
	</div>
</div>
