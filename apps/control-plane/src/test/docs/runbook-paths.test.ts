import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runbooks in docs/runbooks/ name files from the repository root in backticks.
 * This fails when one of those files is moved or deleted, so the runbooks stay true.
 */
const REPO_ROOT = resolve(__dirname, "../../../../..");
const RUNBOOK_DIR = join(REPO_ROOT, "docs/runbooks");
const PATH_PREFIXES = ["apps/", "docs/", "deploy/", "scripts/", "test/"];

function citedPaths(markdown: string): string[] {
  const paths = new Set<string>();
  for (const match of markdown.matchAll(/`([^`\s]+)`/g)) {
    const token = match[1];
    if (!PATH_PREFIXES.some((prefix) => token.startsWith(prefix))) continue;
    // Placeholders and globs ("<id>", "*") stand for many files; skip them.
    if (/[<>*]/.test(token)) continue;
    paths.add(token);
  }
  return [...paths];
}

const runbooks = readdirSync(RUNBOOK_DIR).filter((name) => name.endsWith(".md"));

describe("runbook file paths", () => {
  it("finds the runbooks", () => {
    expect(runbooks.length).toBeGreaterThan(10);
  });

  for (const name of runbooks) {
    it(`${name} cites only files that exist`, () => {
      const markdown = readFileSync(join(RUNBOOK_DIR, name), "utf8");
      const missing = citedPaths(markdown).filter((path) => !existsSync(join(REPO_ROOT, path)));
      expect(missing).toEqual([]);
    });
  }
});
