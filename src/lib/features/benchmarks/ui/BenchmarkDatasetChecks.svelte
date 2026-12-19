<script lang="ts">
	/** What to know about the chosen dataset before running: what doesn't fit, and how to fix it. */
	interface Props {
		state?: "loading" | "ready" | "failed";
		error?: string;
		/** The scenario's title, when the dataset tests something else. */
		mismatch?: string | null;
		personalData?: boolean;
		warnings?: string[];
		reviewed?: boolean;
		modelsWithoutImages?: Array<{ displayName: string }>;
		disabled?: boolean;
		onretry?: () => void;
		onreviewed?: () => void;
		onremovemodels?: () => void;
	}

	let {
		state = "ready",
		error = "",
		mismatch = null,
		personalData = false,
		warnings = [],
		reviewed = true,
		modelsWithoutImages = [],
		disabled = false,
		onretry,
		onreviewed,
		onremovemodels,
	}: Props = $props();
</script>

<div class="space-y-2 empty:hidden" aria-live="polite">
	{#if modelsWithoutImages.length > 0}
		<div class="notice notice--warning">
			<p>
				This dataset sends images, but {modelsWithoutImages.length === 1 ? "this model can't" : "these models can't"} read them:
				{modelsWithoutImages.map((model) => model.displayName).join(", ")}.
			</p>
			<button type="button" class="btn btn--secondary btn--sm mt-2" {disabled} onclick={onremovemodels}>
				Remove {modelsWithoutImages.length === 1 ? "it" : "them"} from the shortlist
			</button>
		</div>
	{/if}
	{#if mismatch}
		<p class="notice notice--warning">This isn't a {mismatch} dataset. Its scores come from its own cases, not from the scenario.</p>
	{/if}
	{#if personalData}
		<p class="notice notice--warning">These cases hold personal data, and every model you compare will receive it.</p>
	{/if}
	{#if state === "failed"}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p>{error}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={onretry}>Retry</button>
		</div>
	{:else if state === "ready"}
		{#if !reviewed}
			<div class="notice notice--warning flex flex-wrap items-center justify-between gap-3">
				<p>Nobody has reviewed this import. You can run it, and the results will say it wasn't reviewed.</p>
				<button type="button" class="btn btn--secondary btn--sm" {disabled} onclick={onreviewed}>Mark as reviewed</button>
			</div>
		{/if}
		{#each warnings as warning (warning)}
			<p class="notice notice--warning">{warning}</p>
		{/each}
	{/if}
</div>
