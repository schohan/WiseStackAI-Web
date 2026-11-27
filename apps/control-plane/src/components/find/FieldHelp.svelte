<script lang="ts">
	interface Props {
		id: string;
		label: string;
		/** What the run uses when the field is left at its starting value. */
		used: string;
		/** When a new user should change the control. */
		why: string;
	}

	let { id, label, used, why }: Props = $props();

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let panel: HTMLDivElement | undefined = $state();
	let panelStyle = $state("");

	function place() {
		const button = root?.querySelector("button");
		if (!button) return;
		const rect = button.getBoundingClientRect();
		const width = Math.min(288, window.innerWidth - 24);
		let left = rect.left;
		if (left + width > window.innerWidth - 12) {
			left = window.innerWidth - 12 - width;
		}
		left = Math.max(12, left);
		const estimatedHeight = 168;
		let top = rect.bottom + 6;
		if (top + estimatedHeight > window.innerHeight - 12) {
			top = Math.max(12, rect.top - estimatedHeight - 6);
		}
		panelStyle = `position:fixed;left:${left}px;top:${top}px;width:${width}px;`;
	}

	function toggle(event: MouseEvent) {
		event.stopPropagation();
		if (open) {
			open = false;
			return;
		}
		place();
		open = true;
	}

	$effect(() => {
		if (!open) return;

		function onPointerDown(event: PointerEvent) {
			const target = event.target;
			if (!(target instanceof Node) || !root?.contains(target)) open = false;
		}

		function onKeyDown(event: KeyboardEvent) {
			if (event.key !== "Escape") return;
			open = false;
			root?.querySelector("button")?.focus();
		}

		panel?.focus();

		function onReflow() {
			place();
		}

		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener("resize", onReflow);
		window.addEventListener("scroll", onReflow, true);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("resize", onReflow);
			window.removeEventListener("scroll", onReflow, true);
		};
	});
</script>

<div class="relative inline-flex" bind:this={root}>
	<button
		type="button"
		class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-500 hover:border-slate-400 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-gray-600 dark:bg-gray-900 dark:text-slate-400 dark:hover:border-gray-500 dark:hover:text-slate-100"
		aria-label={`Help for ${label}`}
		aria-expanded={open}
		aria-controls={id}
		onclick={toggle}
	>
		<svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
			/>
		</svg>
	</button>
	{#if open}
		<div
			{id}
			bind:this={panel}
			role="note"
			tabindex="-1"
			style={panelStyle}
			class="z-50 rounded-lg border border-slate-200 bg-white p-3 text-left shadow-lg outline-none dark:border-gray-700 dark:bg-gray-900"
		>
			<p class="text-xs font-medium text-slate-900 dark:text-white">Value used</p>
			<p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{used}</p>
			<p class="mt-2.5 text-xs font-medium text-slate-900 dark:text-white">When to change it</p>
			<p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{why}</p>
		</div>
	{/if}
</div>
