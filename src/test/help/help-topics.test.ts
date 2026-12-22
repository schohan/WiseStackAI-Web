import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_BY_PAGE, PAGES_WITHOUT_HELP, helpTopicFor } from "../../lib/help/routes";
import { HELP_TOPICS } from "../../lib/help/topics";

const SRC = resolve(__dirname, "../..");
const PAGES = join(SRC, "pages");

const filesIn = (dir: string, ending: string) =>
	readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(ending))
		.map((file) => join(dir, file));

/** App pages someone can read, by route. A page with no layout only redirects. */
const pages = filesIn(join(PAGES, "app"), ".astro")
	.filter((file) => /<\w*Layout\b/.test(readFileSync(file, "utf8")))
	.map((file) => file.slice(PAGES.length).replace(/\.astro$/, "").replace(/\/index$/, ""));

const topicAt = (address: string) => helpTopicFor(new URL(address, "http://app.test"));

describe("help topics", () => {
	it("decides on help for every app page", () => {
		const undecided = pages.filter((page) => !(page in HELP_BY_PAGE) && !PAGES_WITHOUT_HELP.includes(page));
		expect(undecided, "add these pages to src/lib/help/routes.ts").toEqual([]);
	});

	it("lists only pages that exist", () => {
		const gone = [...Object.keys(HELP_BY_PAGE), ...PAGES_WITHOUT_HELP].filter((page) => !pages.includes(page));
		expect(gone).toEqual([]);
	});

	it("opens every topic from somewhere", () => {
		const callers = [
			join(SRC, "lib/help/routes.ts"),
			...filesIn(join(SRC, "components"), ".svelte"),
			...filesIn(join(SRC, "lib"), ".svelte"),
		]
			.map((file) => readFileSync(file, "utf8"))
			.join("\n");
		expect(Object.keys(HELP_TOPICS).filter((id) => !callers.includes(`"${id}"`))).toEqual([]);
	});

	it.each(Object.entries(HELP_TOPICS))("%s says what it is for and explains something", (_id, topic) => {
		expect(topic.title).toBeTruthy();
		expect(topic.purpose).toBeTruthy();
		expect(topic.sections.length).toBeGreaterThan(0);
		for (const section of topic.sections) {
			expect(
				(section.items?.length ?? 0) + (section.steps?.length ?? 0) + (section.links?.length ?? 0),
				section.title,
			).toBeGreaterThan(0);
			for (const link of section.links ?? []) {
				if (link.download) expect(existsSync(resolve(SRC, "..", "public", `.${link.href}`)), link.href).toBe(true);
			}
		}
		// Sections are keyed by title in the panel.
		const titles = topic.sections.map((section) => section.title);
		expect(new Set(titles).size).toBe(titles.length);
	});
});

describe("helpTopicFor", () => {
	it.each([
		["/app", "dashboard"],
		["/app/", "dashboard"],
		["/app/projects/new", "project-new"],
		["/app/projects/65f0", "project-overview"],
		["/app/projects/65f0/settings", "project-settings"],
		["/app/projects/65f0/prompts/new", "prompt-editor"],
		["/app/projects/65f0/datasets", "datasets"],
		["/app/projects/65f0/datasets?dataset=1", "dataset-detail"],
		["/app/projects/65f0/datasets?dataset=1&review=2", "dataset-review"],
		["/app/registry", "registry"],
		["/app/registry/openai/gpt-x", "registry-model"],
		["/app/settings", "settings-profile"],
		["/app/settings?tab=organization", "settings-organization"],
		["/app/admin/registry", "admin-registry-review"],
		["/app/admin/registry?tab=scoring", "admin-registry-scoring"],
	])("%s opens %s", (address, topic) => {
		expect(topicAt(address)).toBe(topic);
	});

	it.each(["/app/onboarding", "/app/collections/shared/abc", "/app/nowhere", "/login"])("%s has no help", (address) => {
		expect(topicAt(address)).toBeNull();
	});
});
