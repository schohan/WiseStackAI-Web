<script lang="ts">
	/** The organization's pass mark, on Settings → Governance. */
	import PassMarkForm from "./PassMarkForm.svelte";

	let { orgId }: { orgId: string } = $props();
	const id = $props.id();
</script>

<section class="panel mb-6 p-5" aria-labelledby="{id}-title">
	<h2 id="{id}-title" class="section-title">Pass mark</h2>
	<p class="mb-4 mt-1 max-w-2xl text-sm text-ink-muted">
		In a dataset test, an answer passes when none of its scores is under this. It decides the cost per passed case and which scores are marked low, in finished tests too. A project can set its own.
	</p>
	<PassMarkForm {orgId} />
</section>
