<script lang="ts">
	import {
		getAuthState,
		initAuthState,
		seedAuthStateFromServer,
		type NavAuthUser,
	} from "../../lib/auth-state.svelte";
	import {
		isNavGroupActive,
		isNavLinkActive,
		visibleMarketingNav,
		type MarketingNavLink,
	} from "../nav";

	interface Props {
		/** User from server-side session so Dashboard is in the first paint. */
		initialUser?: NavAuthUser | null;
		pathname: string;
		/** Stack links for the mobile drawer. */
		vertical?: boolean;
		/** Called when a navigation link is chosen (closes the mobile drawer). */
		onNavigate?: () => void;
	}

	let { initialUser = null, pathname, vertical = false, onNavigate }: Props = $props();

	seedAuthStateFromServer(initialUser);

	$effect(() => {
		initAuthState();
	});

	const authState = $derived(getAuthState());
	const entries = $derived(visibleMarketingNav(Boolean(authState.user)));

	let docsOpen = $state(false);
	let docsRoot = $state<HTMLDivElement | null>(null);

	function closeDocs() {
		docsOpen = false;
	}

	function toggleDocs() {
		docsOpen = !docsOpen;
	}

	function choose() {
		// Close after the click finishes so the mobile drawer does not unmount the
		// link before the browser follows it.
		setTimeout(() => {
			closeDocs();
			onNavigate?.();
		}, 0);
	}

	function handleWindowClick(event: MouseEvent) {
		if (!docsOpen) return;
		if (event.target instanceof Node && docsRoot?.contains(event.target)) return;
		closeDocs();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === "Escape") closeDocs();
	}

	function itemClass(active: boolean): string {
		const tone = active ? "text-brand-600 dark:text-brand-400" : "";
		if (vertical) {
			return `mkt-nav-link block rounded-lg px-3 py-3 text-base hover:bg-slate-50 dark:hover:bg-gray-800 ${tone}`;
		}
		return `mkt-nav-link ${tone}`;
	}

	function summaryClass(active: boolean): string {
		const tone = active ? "text-brand-600 dark:text-brand-400" : "";
		const layout = vertical
			? "flex w-full items-center justify-between rounded-lg px-3 py-3 text-base hover:bg-slate-50 dark:hover:bg-gray-800"
			: "inline-flex items-center gap-1 p-0";
		return `mkt-nav-link cursor-pointer border-0 bg-transparent ${layout} ${tone}`;
	}

	function siblingHrefs(links: MarketingNavLink[]): string[] {
		return links.map((link) => link.href);
	}

	function panelLinkClass(active: boolean): string {
		return `block rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 ${
			active ? "bg-slate-50 dark:bg-gray-800" : ""
		}`;
	}

	function panelLabelClass(active: boolean): string {
		return active
			? "block text-sm font-medium text-brand-600 dark:text-brand-400"
			: "block text-sm font-medium text-slate-900 dark:text-white";
	}
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<div class={vertical ? "flex flex-col items-stretch gap-1" : "flex items-center gap-8"}>
	{#each entries as entry (entry.label)}
		{#if entry.kind === "link"}
			<a
				href={entry.href}
				class={itemClass(isNavLinkActive(pathname, entry.href))}
				aria-current={isNavLinkActive(pathname, entry.href) ? "page" : undefined}
				onclick={choose}
			>
				{entry.label}
			</a>
		{:else}
			<div bind:this={docsRoot} class="relative" class:w-full={vertical}>
				<button
					type="button"
					class={summaryClass(isNavGroupActive(pathname, entry.links))}
					aria-expanded={docsOpen}
					aria-haspopup="true"
					onclick={toggleDocs}
				>
					<span>{entry.label}</span>
					<svg
						class="nav-chevron h-4 w-4 shrink-0 opacity-70"
						class:nav-chevron--open={docsOpen}
						viewBox="0 0 20 20"
						fill="currentColor"
						aria-hidden="true"
					>
						<path
							fill-rule="evenodd"
							d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
							clip-rule="evenodd"
						/>
					</svg>
				</button>
				{#if docsOpen}
				<div class="nav-panel" class:nav-panel--inline={vertical}>
					{#each entry.links as link (link.href)}
						{@const active = isNavLinkActive(pathname, link.href, siblingHrefs(entry.links))}
						<a
							href={link.href}
							class={panelLinkClass(active)}
							aria-current={active ? "page" : undefined}
							onclick={choose}
						>
							<span class={panelLabelClass(active)}>{link.label}</span>
							{#if link.description}
								<span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
									{link.description}
								</span>
							{/if}
						</a>
					{/each}
				</div>
				{/if}
			</div>
		{/if}
	{/each}
</div>

<style>
	.nav-chevron {
		transition: transform 0.15s ease;
	}

	.nav-chevron--open {
		transform: rotate(180deg);
	}

	.nav-panel {
		position: absolute;
		left: 0;
		top: 100%;
		z-index: 50;
		margin-top: 0.5rem;
		width: 18rem;
		padding: 0.5rem;
		border-radius: 0.75rem;
		border: 1px solid rgb(226 232 240);
		background: white;
		box-shadow: 0 10px 30px rgb(15 23 42 / 0.12);
	}

	:global(.dark) .nav-panel {
		border-color: rgb(55 65 81);
		background: rgb(17 24 39);
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
	}

	.nav-panel--inline {
		position: static;
		width: auto;
		margin-top: 0.25rem;
		padding: 0.25rem 0 0.25rem 0.75rem;
		border: 0;
		background: transparent;
		box-shadow: none;
	}

	:global(.dark) .nav-panel--inline {
		background: transparent;
		box-shadow: none;
	}
</style>
