import { capabilitiesByGroup, type Capability } from "./catalog";

export interface DocsNavLink {
  href: string;
  title: string;
  group: string;
}

export const GUIDE_LINKS: DocsNavLink[] = [
  { href: "/docs/quickstart", title: "Quickstart", group: "Guides" },
  { href: "/docs/authentication", title: "Authentication", group: "Guides" },
  { href: "/docs/errors", title: "Errors", group: "Guides" },
  { href: "/docs/mcp", title: "MCP overview", group: "Guides" },
];

export function referenceLinks(kind: "mcp" | "api"): DocsNavLink[] {
  const links: DocsNavLink[] = [];
  for (const { group, entries } of capabilitiesByGroup()) {
    for (const entry of entries) {
      links.push({
        href: kind === "mcp" ? `/docs/mcp/${entry.mcpTool}` : `/docs/api/${entry.id}`,
        title: kind === "mcp" ? entry.mcpTool : `${entry.rest.method} ${entry.id}`,
        group: kind === "mcp" ? `MCP / ${group}` : `REST / ${group}`,
      });
    }
  }
  return links;
}

export function allDocsLinks(): DocsNavLink[] {
  return [
    { href: "/docs", title: "Overview", group: "Guides" },
    ...GUIDE_LINKS,
    { href: "/docs/api", title: "REST reference", group: "REST" },
    ...referenceLinks("mcp"),
    ...referenceLinks("api"),
  ];
}

export function neighborLinks(href: string): {
  previous?: DocsNavLink;
  next?: DocsNavLink;
} {
  const links = allDocsLinks();
  const index = links.findIndex((link) => link.href === href);
  if (index < 0) return {};
  return {
    previous: index > 0 ? links[index - 1] : undefined,
    next: index < links.length - 1 ? links[index + 1] : undefined,
  };
}

export function referenceHeadings(): { id: string; title: string }[] {
  return [
    { id: "summary", title: "Summary" },
    { id: "permission", title: "Permission" },
    { id: "inputs", title: "Inputs" },
    { id: "result", title: "Result" },
    { id: "errors", title: "Errors" },
    { id: "example", title: "Example" },
  ];
}

export function mcpCallSample(entry: Capability): string {
  return JSON.stringify(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: entry.mcpTool, arguments: entry.example.mcpArguments },
    },
    null,
    2,
  );
}
