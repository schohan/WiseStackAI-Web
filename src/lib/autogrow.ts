/** Svelte action for a `<textarea>`: as tall as its text, so nothing is cut off. Pass its value so changes made in code count too. */
export function autogrow(node: HTMLTextAreaElement, _value?: string) {
	const fit = () => {
		node.style.height = "auto";
		// scrollHeight leaves out the borders, which the box's height includes.
		node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
	};
	fit();
	node.addEventListener("input", fit);
	return {
		update: fit,
		destroy() {
			node.removeEventListener("input", fit);
		},
	};
}
