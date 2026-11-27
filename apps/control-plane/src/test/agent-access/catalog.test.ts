import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listCapabilities } from "../../lib/agent-access/catalog.js";
import {
  capabilityDocument,
  hashCapabilityDocument,
  agentCard,
} from "../../lib/agent-access/capability-document.js";

describe("capability catalog", () => {
  it("requires a permission, example, and REST path on every entry", () => {
    for (const entry of listCapabilities()) {
      expect(entry.permission.length).toBeGreaterThan(0);
      expect(entry.example.curl.length).toBeGreaterThan(0);
      expect(entry.example.mcpArguments).toBeTypeOf("object");
      expect(entry.rest.method.length).toBeGreaterThan(0);
      expect(entry.rest.path.startsWith("/api/")).toBe(true);
    }
  });

  it("keeps tool names and REST routes unique", () => {
    const tools = listCapabilities().map((entry) => entry.mcpTool);
    const routes = listCapabilities().map((entry) => `${entry.rest.method} ${entry.rest.path}`);
    expect(new Set(tools).size).toBe(tools.length);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("marks matcher and evaluation runs as poll operations with an id", () => {
    for (const tool of ["run_model_matcher", "run_evaluation"]) {
      const entry = listCapabilities().find((item) => item.mcpTool === tool);
      expect(entry?.completion).toBe("poll");
      const names = entry?.resultFields.map((field) => field.name) ?? [];
      expect(names.some((name) => name === "matchId" || name === "evaluationId")).toBe(true);
    }
  });

  it("uses the scoring category and query parameter names accepted by each transport", () => {
    for (const id of ["find-cheap-models", "estimate-model-matcher"]) {
      const entry = listCapabilities().find((item) => item.id === id);
      expect(entry?.example.mcpArguments.categoryId).toBe("text-generation");
      expect(entry?.example.curl).toContain("?category=text-generation&topN=");
    }
  });

  it("does not expose admin credit or plan changes", () => {
    const blob = JSON.stringify(listCapabilities());
    expect(blob).not.toContain("addCredits");
    expect(blob).not.toContain("change-plan");
    expect(listCapabilities().some((entry) => entry.rest.path.includes("/admin/"))).toBe(false);
  });
});

describe("discovery documents", () => {
  it("uses the catalog ids and a stable hash", () => {
    expect(capabilityDocument().capabilities.map((entry) => entry.id)).toEqual(
      listCapabilities().map((entry) => entry.id),
    );
    expect(hashCapabilityDocument()).toMatch(/^[a-f0-9]{64}$/);
  });

  it("publishes MCP and A2A interfaces with bearer security", () => {
    const card = agentCard("https://app.example.com");
    expect(card.supportedInterfaces.map((item) => item.url)).toEqual([
      "https://app.example.com/api/mcp",
      "https://app.example.com/api/a2a",
    ]);
    expect(card.skills.map((skill) => skill.id)).toEqual([
      "find-cheap-models",
      "run-model-matcher",
      "run-evaluation",
      "billing",
    ]);
    expect(JSON.stringify(card)).toContain("bearer");
  });
});

describe("guide markdown", () => {
  const dir = join(process.cwd(), "apps/control-plane/src/marketing/content/docs");

  function frontmatter(file: string): { draft?: boolean; title?: string } {
    const text = readFileSync(join(dir, file), "utf8");
    const block = text.match(/^---\n([\s\S]*?)\n---/);
    const draft = /draft:\s*true/.test(block?.[1] ?? "");
    const title = block?.[1].match(/title:\s*(.+)/)?.[1];
    return { draft, title };
  }

  it("publishes the three guides and skips drafts", () => {
    const files = readdirSync(dir).filter((file) => file.endsWith(".md"));
    const published = files.map(frontmatter).filter((entry) => !entry.draft);
    expect(published.map((entry) => entry.title).sort()).toEqual([
      "Authentication",
      "Errors",
      "MCP overview",
      "Quickstart",
    ]);
    expect(files.some((file) => frontmatter(file).draft)).toBe(true);
  });
});
