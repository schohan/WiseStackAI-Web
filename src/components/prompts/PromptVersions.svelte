<script lang="ts">
	/** Every saved version of a prompt: its text, what differs from the current one, and reusing it. */
	import { SvelteMap } from "svelte/reactivity";
	import OutputDiff from "../drift/OutputDiff.svelte";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import { getPromptVersion, type PromptTemplateRecord } from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		prompt: PromptTemplateRecord;
		/** Version the project starts from, when this prompt is its default. */
		defaultVersion?: number | null;
		/** Opened on load (`?version=`). */
		initialVersion?: number | null;
		/** Puts an older text in the form; absent for readers. */
		onuse?: (version: number, body: string) => void;
	}

	let { orgId, prompt, defaultVersion = null, initialVersion = null, onuse }: Props = $props();

	let open = $state<number | null>(null);
	let comparing = $state(false);
	let error = $state<string | null>(null);
	/** Versions never change, so each text is fetched once. */
	const bodies = new SvelteMap<number, string>();

	const versions = $derived(prompt.versions.length > 0 ? prompt.versions : [{ version: prompt.version, createdAt: prompt.updatedAt, createdByName: prompt.createdByName }]);
	const text = $derived(open === null ? undefined : open === prompt.version ? prompt.body : bodies.get(open));

	async function show(version: number) {
		error = null;
		if (version === prompt.version || bodies.has(version)) return;
		try {
			bodies.set(version, (await getPromptVersion(orgId, prompt.id, version)).body);
		} catch (err) {
			error = err instanceof Error ? err.message : "This version can't be loaded.";
		}
	}

	function toggle(version: number) {
		open = open === version ? null : version;
		comparing = false;
		if (open !== null) void show(open);
	}

	let opened = false;
	$effect(() => {
		if (opened || !initialVersion || !versions.some((entry) => entry.version === initialVersion)) return;
		opened = true;
		toggle(initialVersion);
	});
</script>

<section id="versions" aria-labelledby="prompt-versions-title" class="scroll-mt-24">
	<h2 id="prompt-versions-title" class="section-title">Versions</h2>
	<p class="mt-1 text-sm text-ink-muted">Every change to the text is kept. Comparisons, benchmarks and approvals name the version they used.</p>
	<ul class="card mt-3 divide-y divide-line overflow-hidden">
		{#each versions as entry (entry.version)}
			{@const isOpen = open === entry.version}
			<li>
				<button
					type="button"
					class="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-surface-muted"
					aria-expanded={isOpen}
					onclick={() => toggle(entry.version)}
				>
					<span class="font-medium text-ink">v{entry.version}</span>
					{#if entry.version === prompt.version}<span class="badge badge--neutral">Current</span>{/if}
					{#if entry.version === defaultVersion}<span class="badge badge--success">Default</span>{/if}
					<span class="text-xs text-ink-subtle">{formatProjectHomeDate(entry.createdAt)}{entry.createdByName ? ` · ${entry.createdByName}` : ""}</span>
					<span class="ml-auto text-xs text-ink-muted" aria-hidden="true">{isOpen ? "Hide" : "Show"}</span>
				</button>
				{#if isOpen}
					<div class="space-y-3 px-4 pb-4">
						{#if error}
							<p class="notice notice--danger text-sm" role="alert">
								{error} <button type="button" class="ml-2 font-medium underline" onclick={() => show(entry.version)}>Retry</button>
							</p>
						{:else if text === undefined}
							<p class="text-sm text-ink-subtle" role="status">Loading v{entry.version}…</p>
						{:else if comparing}
							<OutputDiff baseline={text} latest={prompt.body} baselineLabel="v{entry.version}" latestLabel="v{prompt.version} (current)" />
						{:else}
							<pre class="panel panel--muted max-h-80 overflow-auto whitespace-pre-wrap wrap-anywhere font-sans text-sm text-ink">{text}</pre>
						{/if}
						{#if text !== undefined && entry.version !== prompt.version}
							<div class="flex flex-wrap gap-2">
								<button type="button" class="btn btn--secondary btn--sm" onclick={() => (comparing = !comparing)}>
									{comparing ? `Show v${entry.version} only` : "Compare with current"}
								</button>
								{#if onuse}
									<button type="button" class="btn btn--secondary btn--sm" onclick={() => onuse?.(entry.version, text)}>Use this text</button>
								{/if}
							</div>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</section>
