import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runbooks in docs/runbooks/ name files from the repository root in backticks.
 * This fails when one of those files is moved or deleted, so the runbooks stay true.
 * Git-ignored paths (local env files such as `apps/control-plane/.env`) are skipped: each
 * engineer creates them, so they never exist in CI or a fresh checkout.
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

/** The paths git ignores, from `git check-ignore` (exit 1 means none of them). */
function gitIgnored(paths: string[]): Set<string> {
  if (paths.length === 0) return new Set();
  const result = spawnSync("git", ["check-ignore", "--stdin"], {
    cwd: REPO_ROOT,
    input: paths.join("\n"),
    encoding: "utf8",
  });
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`git check-ignore failed: ${result.stderr || result.error}`);
  }
  return new Set(result.stdout.split("\n").filter(Boolean));
}

const runbooks = readdirSync(RUNBOOK_DIR).filter((name) => name.endsWith(".md"));

describe("runbook file paths", () => {
  it("finds the runbooks", () => {
    expect(runbooks.length).toBeGreaterThan(10);
  });

  for (const name of runbooks) {
    it(`${name} cites only files that exist`, () => {
      const markdown = readFileSync(join(RUNBOOK_DIR, name), "utf8");
      const absent = citedPaths(markdown).filter((path) => !existsSync(join(REPO_ROOT, path)));
      const ignored = gitIgnored(absent);
      expect(absent.filter((path) => !ignored.has(path))).toEqual([]);
    });
  }
});
