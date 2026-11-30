import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createWorkspaceCreationDraft } from "./workspace-creation-draft";

const scope = { userId: "user", orgId: "org", workspaceId: "workspace", teamId: "team" };
const schema = z.object({ prompt: z.string() });
let storage: Map<string, string>;

beforeEach(() => {
	storage = new Map();
	vi.stubGlobal("window", { localStorage: {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	} });
});

afterEach(() => vi.unstubAllGlobals());

describe("workspace creation drafts", () => {
	it("restores the latest saved fields and removes the draft on clear", () => {
		const draft = createWorkspaceCreationDraft("quick-compare", scope, schema);
		expect(draft.read()).toBeNull();
		expect(draft.save({ prompt: "First edit" })).toBe(true);
		draft.save({ prompt: "Latest edit\n" });
		expect(createWorkspaceCreationDraft("quick-compare", scope, schema).read()).toEqual({ prompt: "Latest edit\n" });
		draft.clear();
		expect(draft.read()).toBeNull();
	});

	it("scopes drafts to the workflow, account, organization, workspace, team and existing flow", () => {
		const draft = createWorkspaceCreationDraft("benchmark", scope, schema);
		draft.save({ prompt: "Original draft" });
		for (const field of ["userId", "orgId", "workspaceId", "teamId", "flowId"] as const) {
			expect(createWorkspaceCreationDraft("benchmark", { ...scope, [field]: "different" }, schema).read()).toBeNull();
		}
		expect(createWorkspaceCreationDraft("quick-compare", scope, schema).read()).toBeNull();
	});

	it("ignores invalid data and handles blocked storage without interrupting editing", () => {
		const draft = createWorkspaceCreationDraft("quick-compare", scope, schema);
		draft.save({ prompt: "Valid" });
		const [key] = storage.keys();
		storage.set(key, '{"prompt":123}');
		expect(draft.read()).toBeNull();
		storage.set(key, "invalid JSON");
		expect(draft.read()).toBeNull();
		vi.stubGlobal("window", {
			get localStorage() { throw new Error("Storage blocked"); },
		});
		expect(draft.read()).toBeNull();
		expect(draft.save({ prompt: "Unsaved" })).toBe(false);
		expect(() => draft.clear()).not.toThrow();
	});
});
