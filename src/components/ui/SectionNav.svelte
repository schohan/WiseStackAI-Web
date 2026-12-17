<script lang="ts">
	import { untrack } from "svelte";
	/**
	 * "On this page": links to the page's sections, marking the one in view. Chips on narrow
	 * screens, a sticky list beside the content from lg. Sections need ids and `scroll-mt-24`.
	 */
	type Item = { id: string; label: string };

	let { items, label = "On this page", class: className = "" }: { items: readonly Item[]; label?: string; class?: string } = $props();

	let current = $state<string | null>(null);
	// After a jump to a section, keep it marked until the jump's own (smooth) scroll has stopped,
	// so the sections it passes on the way don't flash in the list.
	let holding = false;
	// A link to one section (#owner) is followed once, when the page opens; later hash changes
	// come from these links, which the browser scrolls to itself.
	let landedOnLink = false;
	let quiet: ReturnType<typeof setTimeout> | undefined;

	// Released by the browser's scrollend; the timer covers browsers without it and jumps
	// that don't scroll at all (already there).
	function release() {
		clearTimeout(quiet);
		quiet = setTimeout(() => (holding = false), 1000);
	}

	function choose(id: string) {
		current = id;
		holding = true;
		release();
	}

	$effect(() => {
		const ids = items.map((item) => item.id);
		// Reading current here would re-run this setup on every change of the marked section.
		untrack(() => (current ??= ids[0] ?? null));
		const visible = new Map<string, boolean>();
		// The first section in page order in the top part of the screen; at the very bottom, the
		// last one that shows (a short last section never reaches the top).
		const pick = () => {
			if (holding) return release();
			const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
			const last = ids.findLast((id) => {
				const box = document.getElementById(id)?.getBoundingClientRect();
				return box !== undefined && box.top < window.innerHeight && box.bottom > 0;
			});
			const first = ids.find((id) => visible.get(id));
			if (atBottom && last) current = last;
			else if (first) current = first;
		};
		window.addEventListener("scroll", pick, { passive: true });
		const scrollEnd = () => {
			clearTimeout(quiet);
			holding = false;
		};
		window.addEventListener("scrollend", scrollEnd);
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
				pick();
			},
			{ rootMargin: "-80px 0px -55% 0px" },
		);
		// Sections can render after this list (they load their own data).
		const watch = () => {
			for (const id of ids) {
				const element = document.getElementById(id);
				if (element && !visible.has(id)) {
					visible.set(id, false);
					observer.observe(element);
				}
			}
		};
		watch();
		// A link to one section (#owner): go there once the sections have finished loading.
		const target = !landedOnLink && ids.some((id) => `#${id}` === window.location.hash) ? window.location.hash.slice(1) : null;
		let settle: ReturnType<typeof setTimeout> | undefined;
		let landed = target === null;
		if (landed) landedOnLink = true;
		const land = () => {
			if (landed) return;
			clearTimeout(settle);
			settle = setTimeout(() => {
				const element = document.getElementById(target!);
				if (!element) return;
				landed = true;
				landedOnLink = true;
				choose(target!);
				element.scrollIntoView({ block: "start" });
			}, 250);
		};
		land();
		const giveUp = setTimeout(() => (landed = landedOnLink = true), 5000);
		const mutations = new MutationObserver(() => {
			watch();
			land();
		});
		mutations.observe(document.body, { childList: true, subtree: true });
		return () => {
			observer.disconnect();
			mutations.disconnect();
			window.removeEventListener("scroll", pick);
			window.removeEventListener("scrollend", scrollEnd);
			clearTimeout(settle);
			clearTimeout(giveUp);
			clearTimeout(quiet);
		};
	});
</script>

<nav class="section-nav {className}" aria-label={label}>
	{#each items as item (item.id)}
		<a class="section-nav-link" href="#{item.id}" aria-current={current === item.id ? "true" : undefined} onclick={() => choose(item.id)}>
			{item.label}
		</a>
	{/each}
</nav>
