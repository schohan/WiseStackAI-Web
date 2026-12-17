import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * App screens take their look from the shared classes in src/styles/components.css and the
 * controls in src/components/ui/ (see "UI and styles" in AGENTS.md). This fails when a
 * screen hand-writes one of those looks again, so pages cannot drift apart.
 *
 * Marketing pages (src/marketing, src/pages outside app/) have their own styles and are skipped.
 */
const SRC = resolve(__dirname, "../..");
const APP_DIRS = ["components", "pages/app", "layouts", "lib"];
const UI_DIR = join(SRC, "components/ui");

function appFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(svelte|astro)$/.test(name)) out.push(path);
    }
  };
  for (const dir of APP_DIRS) walk(join(SRC, dir));
  return out;
}

type Rule = { name: string; fix: string; find: (source: string) => string[] };

/** Opening tags that match `pattern` (tags are short enough to scan with a regex). */
const tags = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map((m) => m[0]);

export const RULES: Rule[] = [
  {
    name: "status colours",
    fix: "Use emerald (success), amber (warning), red (danger) or sky (info).",
    find: (source) => [...source.matchAll(/\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|accent)-(?:green|rose|blue)-\d+/g)].map((m) => m[0]),
  },
  {
    name: "page titles",
    fix: 'Give every <h1> the "page-title" class.',
    find: (source) => tags(source, /<h1\b[^>]*>/g).filter((tag) => !/\bpage-title\b/.test(tag)),
  },
  {
    name: "tab lists",
    fix: 'Use components/ui/Tabs.svelte, or the "tab-list" and "tab" classes.',
    find: (source) => tags(source, /<[a-z]+\b[^>]*role="tablist"[^>]*>/g).filter((tag) => !/\btab-list\b/.test(tag)),
  },
  {
    name: "switches",
    fix: "Use components/ui/Switch.svelte.",
    find: (source) => tags(source, /<[a-z]+\b[^>]*role="switch"[^>]*>/g).filter((tag) => !/\bclass="switch"/.test(tag)),
  },
  {
    name: "section labels",
    fix: 'Use the "eyebrow" class for small uppercase labels.',
    find: (source) =>
      [...source.matchAll(/class="([^"{}]*)"/g)]
        .map((m) => m[1])
        .filter((cls) => /\buppercase\b/.test(cls) && /\btext-xs\b/.test(cls) && /\btracking-wider?\b/.test(cls) && /(^|\s)text-slate-[45]00\b/.test(cls)),
  },
];

describe("shared styles", () => {
  const files = appFiles();

  for (const rule of RULES) {
    it(`no hand-written ${rule.name}`, () => {
      const offenders: string[] = [];
      for (const file of files) {
        if (rule.name === "switches" && file.startsWith(UI_DIR)) continue;
        for (const hit of rule.find(readFileSync(file, "utf8"))) {
          offenders.push(`${relative(SRC, file)}: ${hit.replace(/\s+/g, " ").slice(0, 120)}`);
        }
      }
      expect(offenders, rule.fix).toEqual([]);
    });
  }
});
