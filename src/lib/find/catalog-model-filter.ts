import { registryCapabilityMatchesFilter } from "../modules/model-registry/registry-capabilities";

/** Match catalog model capabilities against selected use-case filter labels. */
export function catalogCapabilitiesMatchFilters(
	capabilities: string[],
	filterLabels: string[],
): boolean {
	if (!filterLabels.length) return true;
	if (!(capabilities ?? []).length) return false;
	return registryCapabilityMatchesFilter(capabilities, filterLabels);
}
