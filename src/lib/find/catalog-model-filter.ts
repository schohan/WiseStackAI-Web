import { normalizeCapabilityLabel } from "../modules/model-registry/registry-capabilities";

/** Loose match between catalog model capability strings and registry filter labels. */
export function catalogCapabilitiesMatchFilters(
	capabilities: string[],
	filterLabels: string[],
): boolean {
	if (!filterLabels.length) return true;
	const caps = (capabilities ?? []).map(normalizeCapabilityLabel).filter(Boolean);
	if (caps.length === 0) return false;

	return filterLabels.every((filter) => {
		const f = normalizeCapabilityLabel(filter);
		if (f === "chat") {
			return caps.some(
				(c) =>
					c === "chat" ||
					c.includes("chat") ||
					c.includes("conversation") ||
					c === "text-generation",
			);
		}
		if (f === "text-to-image") {
			return caps.some(
				(c) => c.includes("image") || c.includes("vision") || c.includes("text-to-image"),
			);
		}
		if (f === "text-to-speech") {
			return caps.some(
				(c) => c.includes("speech") || c.includes("audio") || c.includes("voice"),
			);
		}
		if (f === "text-to-video" || f === "image-to-video") {
			return caps.some((c) => c.includes("video") || c.includes("multimodal"));
		}
		if (f === "image editing") {
			return caps.some((c) => c.includes("image") || c.includes("vision") || c.includes("edit"));
		}
		return caps.some((c) => c === f || c.includes(f) || f.includes(c));
	});
}
