import type { HelpTopicId } from "./topics";

type Place = Pick<URL, "pathname" | "search">;
type Topic = HelpTopicId | ((params: URLSearchParams) => HelpTopicId);

const REGISTRY_TABS: Record<string, HelpTopicId> = {
	sources: "admin-registry-sources",
	inference: "admin-registry-live",
	scoring: "admin-registry-scoring",
};

/**
 * The help for each app page, by its route file under `src/pages/app` (`[param]` stands for one
 * part of the address). `src/test/help/help-topics.test.ts` fails when a page is in neither this
 * list nor `PAGES_WITHOUT_HELP`.
 */
export const HELP_BY_PAGE: Record<string, Topic> = {
	"/app": "dashboard",
	"/app/projects": "projects",
	"/app/projects/new": "project-new",
	"/app/projects/[projectId]": "project-overview",
	"/app/projects/[projectId]/compare/new": "compare-new",
	"/app/projects/[projectId]/compare/[matchId]": "compare-results",
	"/app/projects/[projectId]/prompts": "prompts",
	"/app/projects/[projectId]/prompts/new": "prompt-editor",
	"/app/projects/[projectId]/prompts/[promptId]": "prompt-editor",
	"/app/projects/[projectId]/datasets": (params) =>
		params.has("review") ? "dataset-review" : params.has("dataset") ? "dataset-detail" : "datasets",
	"/app/projects/[projectId]/benchmark": "benchmarks",
	"/app/projects/[projectId]/benchmark/new": "benchmark-new",
	"/app/projects/[projectId]/benchmark/[benchmarkId]": "benchmark-detail",
	"/app/projects/[projectId]/benchmark/[benchmarkId]/runs/[runId]": "benchmark-results",
	"/app/benchmarks/[benchmarkId]": "benchmark-results",
	"/app/projects/[projectId]/watches": "project-watches",
	"/app/projects/[projectId]/settings": "project-settings",
	"/app/collections": "collections",
	"/app/registry": "registry",
	"/app/registry/[...modelRef]": "registry-model",
	"/app/examples/model-matches/[scenarioId]": "example-compare",
	"/app/examples/benchmarks/[scenarioId]": "example-benchmark",
	"/app/planning": "planning",
	"/app/spend": "spend",
	"/app/teams": "teams",
	"/app/members": "members",
	"/app/settings": (params) => (params.get("tab") === "organization" ? "settings-organization" : "settings-profile"),
	"/app/settings/model-access": "settings-model-access",
	"/app/settings/ai-defaults": "settings-ai-defaults",
	"/app/settings/billing": "settings-billing",
	"/app/settings/credit-limits": "settings-credit-limits",
	"/app/settings/governance": "settings-governance",
	"/app/settings/integrations": "settings-integrations",
	"/app/settings/reports": "settings-reports",
	"/app/admin/tenants": "admin-tenants",
	"/app/admin/tenants/[orgId]": "admin-tenant",
	"/app/admin/features": "admin-features",
	"/app/admin/registry": (params) => REGISTRY_TABS[params.get("tab") ?? ""] ?? "admin-registry-review",
	"/app/admin/jobs": "admin-jobs",
	"/app/admin/examples": "admin-examples",
	"/app/admin/audit": "admin-audit",
	"/app/admin/logs": "admin-logs",
	"/app/admin/ops": "admin-ops",
	"/app/admin/spend": "admin-spend",
	"/app/admin/discovery-categories": "admin-discovery-categories",
	"/app/admin/platform-models": "admin-platform-models",
	"/app/admin/run-limits": "admin-run-limits",
	"/app/admin/provenance": "admin-provenance",
	"/app/admin/api-console": "admin-api-console",
};

/** Pages with nothing to explain. Pages that only redirect don't need listing. */
export const PAGES_WITHOUT_HELP = [
	"/app/no-access",
	"/app/suspended",
	// Walks the reader through itself.
	"/app/onboarding",
	"/app/collections/shared/[shareToken]",
];

function matches(page: string, path: string): boolean {
	const want = page.split("/");
	const have = path.split("/");
	if (want.at(-1)?.startsWith("[...")) {
		return have.length >= want.length && want.slice(0, -1).every((part, i) => part === have[i]);
	}
	return want.length === have.length && want.every((part, i) => part === have[i] || (part.startsWith("[") && have[i] !== ""));
}

/** The help for an address, or null when the page has none. A fixed page wins over a `[param]` one. */
export function helpTopicFor(place: Place): HelpTopicId | null {
	const path = place.pathname.replace(/\/+$/, "");
	const page = path in HELP_BY_PAGE
		? path
		: PAGES_WITHOUT_HELP.includes(path)
			? undefined
			: Object.keys(HELP_BY_PAGE).find((candidate) => matches(candidate, path));
	if (!page) return null;
	const topic = HELP_BY_PAGE[page];
	return typeof topic === "function"
		? topic(new URLSearchParams(place.search))
		: topic;
}
