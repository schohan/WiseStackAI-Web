<script lang="ts">
	interface Props {
		contexts: string[][];
		oncontextschange: (contexts: string[][]) => void;
	}

	let { contexts, oncontextschange }: Props = $props();

	function addGroup() {
		oncontextschange([...contexts, [""]]);
	}

	function removeGroup(index: number) {
		oncontextschange(contexts.filter((_, i) => i !== index));
	}

	function updateGroup(index: number, text: string) {
		const chunks = text
			.split("\n---\n")
			.map((c) => c.trim())
			.filter(Boolean);
		const next = [...contexts];
		next[index] = chunks.length > 0 ? chunks : [""];
		oncontextschange(next);
	}
</script>

<div class="card p-5 space-y-4">
	<div class="flex items-center justify-between">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Context groups</h2>
		<button type="button" class="btn btn--secondary text-xs" onclick={addGroup}>Add group</button>
	</div>
	<p class="text-xs text-slate-500">
		Each group is a themed set of text chunks. Separate chunks with a line containing only <code>---</code>.
	</p>

	{#if contexts.length === 0}
		<p class="text-sm text-slate-500">No context groups yet. Add one to get started.</p>
	{:else}
		{#each contexts as group, i (i)}
			<div class="border border-slate-200 dark:border-gray-700 rounded-lg p-3 space-y-2">
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-slate-600">Group {i + 1}</span>
					<button type="button" class="text-xs text-slate-400 hover:text-red-500" onclick={() => removeGroup(i)}>
						Remove
					</button>
				</div>
				<textarea
					class="form-input w-full text-sm"
					rows="4"
					placeholder="Paste context chunks…"
					value={group.join("\n---\n")}
					oninput={(e) => updateGroup(i, (e.currentTarget as HTMLTextAreaElement).value)}
				></textarea>
			</div>
		{/each}
	{/if}
</div>
