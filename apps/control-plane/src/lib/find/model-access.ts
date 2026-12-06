/**
 * The org's model access lists (model filter layer 1), shared by the pickers and the server.
 *
 * Creators are who made a model: the `inferenceId` prefix (`deepseek` in `deepseek/deepseek-r1`).
 * Hosts are who serve it: OpenRouter's provider slug for an endpoint (`amazon-bedrock`), which is
 * also what OpenRouter's `provider.only` routing takes. OpenRouter itself is the runner, not a host.
 */

export type ModelAccessMode = "allow" | "deny";

export interface ModelAccessList {
	mode: ModelAccessMode;
	/** Empty means no restriction. */
	ids: string[];
}

export interface ModelAccess {
	creators: ModelAccessList;
	hosts: ModelAccessList;
}

export const EMPTY_MODEL_ACCESS: ModelAccess = {
	creators: { mode: "deny", ids: [] },
	hosts: { mode: "deny", ids: [] },
};

/** One host serving a model, with its price in USD per 1M tokens. */
export interface ModelHost {
	id: string;
	name: string;
	inputPer1m: number;
	outputPer1m: number;
}

export interface ModelAccessFacts {
	creatorSlug: string;
	/** Undefined when the registry has no endpoint data for the model. */
	hosts?: readonly ModelHost[];
}

export type ModelAccessGap = "creator" | "host";

/** OpenRouter's provider slug for an endpoint: the tag's first segment, else the slugged name. */
export function hostIdFromEndpoint(tag: string | undefined, providerName: string | undefined): string {
	const fromTag = tag?.split("/")[0]?.trim().toLowerCase();
	if (fromTag) return fromTag;
	return (providerName ?? "")
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

export function hasModelAccessRules(access: ModelAccess | null | undefined): boolean {
	return Boolean(access && (access.creators.ids.length > 0 || access.hosts.ids.length > 0));
}

function listAllows(list: ModelAccessList, id: string): boolean {
	if (list.ids.length === 0) return true;
	const listed = list.ids.includes(id.toLowerCase());
	return list.mode === "allow" ? listed : !listed;
}

/**
 * The hosts a run may use. Null means any host (no host list). Empty means none, including a model
 * with no endpoint data while a host list is set, since its hosts cannot be checked.
 */
export function allowedHosts(model: ModelAccessFacts, access: ModelAccess | null | undefined): ModelHost[] | null {
	if (!access || access.hosts.ids.length === 0) return null;
	return (model.hosts ?? []).filter((host) => listAllows(access.hosts, host.id));
}

/** Which list hides the model, creator first. Null when it passes both. */
export function modelAccessGap(model: ModelAccessFacts, access: ModelAccess | null | undefined): ModelAccessGap | null {
	if (!access) return null;
	if (!listAllows(access.creators, model.creatorSlug)) return "creator";
	const hosts = allowedHosts(model, access);
	if (hosts !== null && hosts.length === 0) return "host";
	return null;
}

/** The cheapest allowed host, whose price runs are projected at. Null when any host may serve it. */
export function pricedHost(model: ModelAccessFacts, access: ModelAccess | null | undefined): ModelHost | null {
	const hosts = allowedHosts(model, access);
	if (!hosts?.length) return null;
	return [...hosts].sort((a, b) => a.inputPer1m + a.outputPer1m - (b.inputPer1m + b.outputPer1m))[0];
}

/** Validates and normalizes a stored or submitted value. Returns null when it is malformed. */
export function readModelAccess(raw: unknown): ModelAccess | null {
	if (raw == null) return EMPTY_MODEL_ACCESS;
	if (typeof raw !== "object" || Array.isArray(raw)) return null;
	const record = raw as Record<string, unknown>;
	const creators = readList(record.creators);
	const hosts = readList(record.hosts);
	return creators && hosts ? { creators, hosts } : null;
}

const MAX_IDS = 500;
const ID_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,79}$/;

function readList(raw: unknown): ModelAccessList | null {
	if (raw == null) return { mode: "deny", ids: [] };
	if (typeof raw !== "object" || Array.isArray(raw)) return null;
	const record = raw as Record<string, unknown>;
	const mode = record.mode ?? "deny";
	if (mode !== "allow" && mode !== "deny") return null;
	const ids = record.ids ?? [];
	if (!Array.isArray(ids) || ids.length > MAX_IDS) return null;
	const normalized: string[] = [];
	for (const id of ids) {
		if (typeof id !== "string") return null;
		const value = id.trim().toLowerCase();
		if (!ID_PATTERN.test(value)) return null;
		if (!normalized.includes(value)) normalized.push(value);
	}
	return { mode, ids: normalized };
}
