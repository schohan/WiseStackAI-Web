export interface MarketingNavLink {
	href: string;
	label: string;
	description?: string;
	/** Render only after a session is present. */
	signedInOnly?: boolean;
}

export interface MarketingNavGroup {
	kind: "group";
	label: string;
	links: MarketingNavLink[];
}

export interface MarketingNavItem {
	kind: "link";
	href: string;
	label: string;
	signedInOnly?: boolean;
}

export type MarketingNavEntry = MarketingNavItem | MarketingNavGroup;

/**
 * Header destinations. Blog and About stay in the footer:
 * the blog has no posts, and About is company background rather than a next step.
 */
export const marketingNav: MarketingNavEntry[] = [
	{ kind: "link", href: "/app", label: "Dashboard", signedInOnly: true },
	{ kind: "link", href: "/features", label: "Features" },
	{ kind: "link", href: "/pricing", label: "Pricing" },
	{
		kind: "group",
		label: "Docs",
		links: [
			{
				href: "/docs",
				label: "Overview",
				description: "Guides and references",
			},
			{
				href: "/docs/quickstart",
				label: "Quickstart",
				description: "Create a key and rank models",
			},
			{
				href: "/docs/authentication",
				label: "Authentication",
				description: "Keys, organizations, and permissions",
			},
			{
				href: "/docs/api",
				label: "API reference",
				description: "The same operations over HTTP",
			},
			{
				href: "/docs/mcp",
				label: "MCP reference",
				description: "Connect an agent and call a tool",
			},
			{
				href: "/changelog",
				label: "Changelog",
				description: "What shipped recently",
			},
		],
	},
	{ kind: "link", href: "/contact", label: "Contact" },
];

export function visibleMarketingNav(signedIn: boolean): MarketingNavEntry[] {
	return marketingNav.filter((entry) => entry.kind === "group" || !entry.signedInOnly || signedIn);
}

function pathOf(href: string): string {
	return href.split("#")[0] || "/";
}

/** True when this href is the current page, preferring a longer sibling match. */
export function isNavLinkActive(pathname: string, href: string, siblingHrefs: string[] = []): boolean {
	const path = pathOf(href);
	if (path === "/") return pathname === "/";

	const matches =
		pathname === path || (path !== "/" && pathname.startsWith(`${path}/`));
	if (!matches) return false;

	const hasMoreSpecificSibling = siblingHrefs.some((sibling) => {
		const siblingPath = pathOf(sibling);
		if (siblingPath === path || siblingPath.length <= path.length) return false;
		return pathname === siblingPath || pathname.startsWith(`${siblingPath}/`);
	});
	return !hasMoreSpecificSibling;
}

export function isNavGroupActive(pathname: string, links: MarketingNavLink[]): boolean {
	const hrefs = links.map((link) => link.href);
	return links.some((link) => isNavLinkActive(pathname, link.href, hrefs));
}
