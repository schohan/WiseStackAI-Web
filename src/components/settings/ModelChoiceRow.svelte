<script lang="ts">
	/**
	 * One model choice (Text, Image, Audio / video): the model in effect, where it comes from, a search
	 * to choose another, and up to two reset actions. Shared by the superadmin Default models page and
	 * the org's AI defaults.
	 */
	interface EligibleModel {
		inferenceId: string;
		displayName: string;
		providerSlug: string;
	}

	interface Props {
		label: string;
		description: string;
		inUse?: boolean;
		inferenceId: string | null;
		displayName: string | null;
		/** Where the model comes from, e.g. "Default" or "Chosen for your organization". */
		sourceText: string;
		/** Smaller lines under the model, e.g. the default or the environment variable. */
		details?: string[];
		canSelect: boolean;
		disabled?: boolean;
		search: (query: string) => Promise<EligibleModel[]>;
		onchoose: (inferenceId: string) => void | Promise<void>;
		resetLabel?: string;
		onreset?: () => void | Promise<void>;
		secondaryLabel?: string;
		onsecondary?: () => void | Promise<void>;
	}

	let {
		label,
		description,
		inUse = true,
		inferenceId,
		displayName,
		sourceText,
		details = [],
		canSelect,
		disabled = false,
		search,
		onchoose,
		resetLabel,
		onreset,
		secondaryLabel,
		onsecondary,
	}: Props = $props();

	const inputId = $props.id();
	let query = $state("");
	let matches = $state<EligibleModel[]>([]);
	let searching = $state(false);
	let timer: ReturnType<typeof setTimeout> | null = null;
	let lastQuery = "";

	function onInput(value: string) {
		query = value;
		if (timer) clearTimeout(timer);
		const trimmed = value.trim();
		if (trimmed.length < 2) {
			matches = [];
			searching = false;
			return;
		}
		searching = true;
		timer = setTimeout(async () => {
			lastQuery = trimmed;
			const found = await search(trimmed).catch(() => []);
			if (lastQuery === trimmed) {
				matches = found;
				searching = false;
			}
		}, 200);
	}

	async function choose(id: string) {
		await onchoose(id);
		query = "";
		matches = [];
	}
</script>

<section class="rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{label}</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
		</div>
		<span class="flex flex-wrap gap-1">
			{#if !inUse}
				<span class="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Not used yet</span>
			{/if}
			{#if inUse || inferenceId}
				<span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-gray-800 dark:text-slate-200">{sourceText}</span>
			{/if}
		</span>
	</div>
	<p class="mt-3 text-sm text-slate-800 dark:text-slate-100">
		{#if inferenceId}
			{displayName ?? inferenceId}
			<span class="font-mono text-xs text-slate-500">({inferenceId})</span>
		{:else if !inUse}
			None chosen yet.
		{:else}
			No model available.
		{/if}
	</p>
	{#each details as line (line)}
		<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{line}</p>
	{/each}

	{#if canSelect}
		<label class="mt-4 block text-sm" for={inputId}>
			<span class="text-xs font-medium text-slate-500">Choose another model</span>
		</label>
		<input
			id={inputId}
			class="form-input mt-1 w-full text-sm"
			placeholder="Search by name, at least 2 characters"
			value={query}
			{disabled}
			oninput={(event) => onInput(event.currentTarget.value)}
		/>
		{#if searching}
			<p class="mt-2 text-xs text-slate-500">Searching…</p>
		{:else if query.trim().length >= 2 && matches.length === 0}
			<p class="mt-2 text-xs text-slate-500">No suitable models match that search.</p>
		{:else if matches.length > 0}
			<ul class="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-gray-800 dark:border-gray-700">
				{#each matches as model (model.inferenceId)}
					<li>
						<button
							type="button"
							class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-gray-800"
							{disabled}
							onclick={() => choose(model.inferenceId)}
						>
							<span>
								{model.displayName}
								<span class="font-mono text-xs text-slate-500">{model.inferenceId}</span>
							</span>
							<span class="text-xs text-brand-700 dark:text-brand-300">Use</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}

	{#if onreset || onsecondary}
		<div class="mt-3 flex flex-wrap gap-4">
			{#if onreset && resetLabel}
				<button type="button" class="link text-sm" {disabled} onclick={() => onreset?.()}>{resetLabel}</button>
			{/if}
			{#if onsecondary && secondaryLabel}
				<button type="button" class="link text-sm" {disabled} onclick={() => onsecondary?.()}>{secondaryLabel}</button>
			{/if}
		</div>
	{/if}
</section>
