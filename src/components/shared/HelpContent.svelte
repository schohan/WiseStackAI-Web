<script lang="ts">
	import type { HelpTopic } from "../../lib/help/types";

	let { topic }: { topic: HelpTopic } = $props();
</script>

<p>{topic.purpose}</p>

{#each topic.sections as section (section.title)}
	<section>
		<h3 class="eyebrow mb-2">{section.title}</h3>
		{#if section.note}<p class="mb-2">{section.note}</p>{/if}
		{#if section.steps}
			<ol class="list-decimal space-y-2 pl-4">
				{#each section.steps as step, index (index)}<li>{step}</li>{/each}
			</ol>
		{/if}
		{#if section.items}
			<ul class="list-disc space-y-2 pl-4">
				{#each section.items as item, index (index)}
					<li>{#if item.term}<strong class="font-medium text-ink">{item.term}</strong>:{" "}{/if}{item.text}</li>
				{/each}
			</ul>
		{/if}
		{#if section.links}
			<ul class="space-y-1">
				{#each section.links as link (link.href)}
					<li><a class="link" href={link.href} download={link.download}>{link.label}</a>{#if link.note}{" · "}{link.note}{/if}</li>
				{/each}
			</ul>
		{/if}
	</section>
{/each}
