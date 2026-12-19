/** Svelte action for a `<details>` menu: closes it on a click outside or Escape, which a plain one doesn't do. */
export function dismissable(node: HTMLDetailsElement) {
	const onPointerDown = (event: PointerEvent) => {
		if (node.open && !node.contains(event.target as Node)) node.open = false;
	};
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !node.open) return;
		node.open = false;
		node.querySelector("summary")?.focus();
	};
	document.addEventListener("pointerdown", onPointerDown);
	document.addEventListener("keydown", onKeydown);
	return {
		destroy() {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeydown);
		},
	};
}
