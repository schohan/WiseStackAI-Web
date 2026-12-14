import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Living docs (everything under docs/ except archive/ and plans/) name files in backticks.
 * This fails when one of those files is moved or deleted, so the docs stay true to the code.
 *
 * A path is checked when it starts with a repository folder (`apps/`, `docs/`, `deploy/`,
 * `scripts/`) or with an app source folder (`lib/`, `pages/`, `components/`, `runtime/`,
 * `layouts/`, `marketing/`), which is read from apps/control-plane/src.
 * Git-ignored paths (local env files such as `apps/control-plane/.env`) are skipped: each
 * engineer creates them, so they never exist in CI or a fresh checkout.
 */
const REPO_ROOT = resolve(__dirname, "../../../../..");
const DOCS_DIR = join(REPO_ROOT, "docs");
const APP_SRC = "apps/control-plane/src";
const SKIPPED_DIRS = new Set(["archive", "plans"]);
const REPO_PREFIXES = ["apps/", "docs/", "deploy/", "scripts/"];
const APP_PREFIXES = ["lib/", "pages/", "components/", "runtime/", "layouts/", "marketing/"];

/** Repository-relative paths cited in backticks, with app source paths moved under apps/control-plane/src. */
export function citedPaths(markdown: string): string[] {
  const paths = new Set<string>();
  for (const match of markdown.matchAll(/`([^`\s]+)`/g)) {
    // `file.ts:42` and `file.ts#L42` point into a file; check the file.
    const token = match[1].replace(/(:\d+(-\d+)?|#L?\d+)$/, "").replace(/\/$/, "");
    // Placeholders, globs and elisions ("<id>", "*", "...") stand for many files; skip them.
    if (/[<>*]|\.\.\./.test(token)) continue;
    if (REPO_PREFIXES.some((prefix) => token.startsWith(prefix))) paths.add(token);
    else if (APP_PREFIXES.some((prefix) => token.startsWith(prefix))) paths.add(`${APP_SRC}/${token}`);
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

function livingDocs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return dir === DOCS_DIR && SKIPPED_DIRS.has(name) ? [] : livingDocs(path);
    return name.endsWith(".md") ? [path] : [];
  });
}

const docs = livingDocs(DOCS_DIR);

describe("doc file paths", () => {
  it("finds the docs, runbooks included", () => {
    expect(docs.some((path) => path.includes("/runbooks/"))).toBe(true);
    expect(docs.length).toBeGreaterThan(40);
  });

  it("reads app source paths from apps/control-plane/src", () => {
    expect(citedPaths("`lib/auth.ts:46` and `deploy/ops` and `<id>` and `a/b`")).toEqual([
      "apps/control-plane/src/lib/auth.ts",
      "deploy/ops",
    ]);
  });

  for (const path of docs) {
    const name = relative(REPO_ROOT, path);
    it(`${name} cites only files that exist`, () => {
      const absent = citedPaths(readFileSync(path, "utf8")).filter((cited) => !existsSync(join(REPO_ROOT, cited)));
      const ignored = gitIgnored(absent);
      expect(absent.filter((cited) => !ignored.has(cited))).toEqual([]);
    });
  }
});
