<script lang="ts">
	interface Props {
		texts: string[];
		ontextschange: (texts: string[]) => void;
	}

	let { texts, ontextschange }: Props = $props();
</script>

<section class="space-y-3" aria-labelledby="pasted-text-title">
	<div>
		<h3 id="pasted-text-title" class="section-title">Your text</h3>
		<p class="text-sm text-ink-muted">
			Questions are written from what you paste. Use one box per topic; a line with only <code>---</code> splits a box into passages.
		</p>
	</div>
	{#each texts as text, index (index)}
		<div>
			<div class="mb-1 flex items-center justify-between gap-2">
				<label class="form-label mb-0" for="pasted-text-{index}">Topic {index + 1}</label>
				{#if texts.length > 1}
					<button type="button" class="btn btn--ghost btn--sm" aria-label="Remove topic {index + 1}"
						onclick={() => ontextschange(texts.filter((_, i) => i !== index))}>Remove</button>
				{/if}
			</div>
			<textarea
				id="pasted-text-{index}"
				class="form-input w-full text-sm"
				rows="6"
				placeholder="Paste a policy, an FAQ or product notes"
				value={text}
				oninput={(event) => ontextschange(texts.with(index, event.currentTarget.value))}
			></textarea>
		</div>
	{/each}
	<button type="button" class="btn btn--secondary btn--sm" onclick={() => ontextschange([...texts, ""])}>Add another topic</button>
</section>
