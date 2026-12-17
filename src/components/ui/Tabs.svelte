<script lang="ts" generics="T extends string">
	/**
	 * A WAI-ARIA tab list. It renders only the tabs: give each panel
	 * `id="{idPrefix}-panel-{tab.id}"`, `role="tabpanel"` and
	 * `aria-labelledby="{idPrefix}-tab-{tab.id}"`.
	 * Arrow keys, Home and End move between tabs.
	 */
	type Tab = { id: T; label: string; count?: string | number | null };

	let {
		tabs,
		selected,
		label,
		idPrefix,
		onSelect,
		class: className = "",
		tablist = $bindable(null),
	}: {
		tabs: readonly Tab[];
		selected: T | null;
		/** Accessible name of the tab list. */
		label: string;
		idPrefix: string;
		onSelect: (id: T) => void;
		class?: string;
		tablist?: HTMLElement | null;
	} = $props();

	function onKeydown(event: KeyboardEvent) {
		const index = Math.max(0, tabs.findIndex((tab) => tab.id === selected));
		const next =
			event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length]
			: event.key === "ArrowLeft" ? tabs[(index - 1 + tabs.length) % tabs.length]
			: event.key === "Home" ? tabs[0]
			: event.key === "End" ? tabs[tabs.length - 1]
			: null;
		if (!next) return;
		event.preventDefault();
		onSelect(next.id);
		document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
	}
</script>

<div class="tab-list {className}" role="tablist" aria-label={label} tabindex="-1" bind:this={tablist} onkeydown={onKeydown}>
	{#each tabs as tab (tab.id)}
		<button
			type="button"
			role="tab"
			class="tab"
			id="{idPrefix}-tab-{tab.id}"
			aria-selected={selected === tab.id}
			aria-controls="{idPrefix}-panel-{tab.id}"
			tabindex={selected === tab.id ? 0 : -1}
			onclick={() => onSelect(tab.id)}
		>
			{tab.label}
			{#if tab.count !== undefined && tab.count !== null && tab.count !== ""}
				<span class="tab-count">{tab.count}</span>
			{/if}
		</button>
	{/each}
</div>
