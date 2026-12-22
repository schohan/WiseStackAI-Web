<script lang="ts">
	/**
	 * The help icon. It opens the right-hand panel, the only place help is shown.
	 * With no `topic` it explains the screen at the current address (the top bar's icon).
	 */
	import GuideSlideOver from "./GuideSlideOver.svelte";
	import HelpContent from "./HelpContent.svelte";
	import { helpTopicFor } from "../../lib/help/routes";
	import type { HelpTopicId } from "../../lib/help/topics";
	import type { HelpTopic } from "../../lib/help/types";

	interface Props {
		/** A named topic, or the help itself when the words belong to the caller. */
		topic?: HelpTopicId | HelpTopic;
		/** What the help is about, for screen readers. */
		label?: string;
		/** Small enough to sit beside a field's label. */
		compact?: boolean;
	}

	let { topic, label = "Help for this screen", compact = false }: Props = $props();

	let open = $state(false);
	let shown = $state<HelpTopic | null>(null);
	let failed = $state(false);

	async function show() {
		open = true;
		failed = false;
		if (typeof topic === "object") {
			shown = topic;
			return;
		}
		// The address can change without a page load, so read it now.
		const id = topic ?? helpTopicFor(window.location);
		shown = null;
		if (!id) {
			failed = true;
			return;
		}
		try {
			// Loaded on first use, so pages don't carry every screen's help.
			shown = (await import("../../lib/help/topics")).HELP_TOPICS[id];
		} catch {
			failed = true;
		}
	}
</script>

<button
	type="button"
	class="btn btn--ghost btn--icon text-ink-muted {compact ? 'size-7' : ''}"
	aria-label={label}
	aria-haspopup="dialog"
	aria-expanded={open}
	title={label}
	onclick={show}
>
	<svg class={compact ? "size-4" : "size-5"} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		<path
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
		/>
	</svg>
</button>

<GuideSlideOver {open} title={shown?.title ?? "Help"} subtitle={shown?.subtitle} onclose={() => (open = false)}>
	{#if shown}
		<HelpContent topic={shown} />
	{:else if failed}
		<p role="alert">Couldn't load the help. <button type="button" class="link" onclick={show}>Try again</button></p>
	{:else}
		<p role="status">Loading help…</p>
	{/if}
</GuideSlideOver>
