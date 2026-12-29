import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../pages/api/orgs/[orgId]/benchmarks/index";

const { requirePermission, findMatch, resolveModels, createBenchmark } = vi.hoisted(() => ({
	requirePermission: vi.fn(),
	findMatch: vi.fn(),
	resolveModels: vi.fn(),
	createBenchmark: vi.fn(),
}));

vi.mock("../db-config", () => ({ getMongoDb: () => ({}) }));
vi.mock("../middleware", () => ({
	requireAuth: () => ({ user: { id: "111111111111111111111111" } }),
	requirePermission,
	resolveTenantContext: (_db: unknown, params: { orgId: string }) => new ObjectId(params.orgId),
	resolveTeamIdForRequest: (_db: unknown, _request: Request, _org: ObjectId, _user: string, id: string) => new ObjectId(id),
}));
vi.mock("../features/quick-compare/workflows/quick-compare/quick-compare.repository", () => ({
	QuickCompareRepository: class { findById = findMatch; },
}));
vi.mock("../features/model-registry/workflows/catalog/inference-registry.service", () => ({
	InferenceRegistryService: class { resolveCatalogModelIds = resolveModels; },
}));
vi.mock("../features/benchmarks/workflows/runs/benchmark.service", () => ({
	BenchmarkService: class { createBenchmark = createBenchmark; },
}));

const orgId = new ObjectId();
const teamId = new ObjectId();
const projectId = new ObjectId();
const matchId = new ObjectId();
const modelId = new ObjectId().toString();
const match = {
	_id: matchId, teamId, projectId: projectId, status: "completed",
	prompt: "Route this support request",
	context: "Use the approved routing categories",
	models: [
		{ inferenceId: "provider/current", displayName: "Current model" },
		{ inferenceId: "provider/retired", displayName: "Retired model" },
	],
};

function create(overrides: Record<string, unknown> = {}) {
	const url = new URL(`http://localhost/api/orgs/${orgId}/benchmarks`);
	return POST({
		params: { orgId: orgId.toString() },
		request: new Request(url, { method: "POST", body: JSON.stringify({
			name: "Support routing", draft: true, sourceMatchId: matchId.toString(),
			teamId: teamId.toString(), projectId: projectId.toString(), ...overrides,
		}) }),
	} as unknown as APIContext);
}

beforeEach(() => {
	vi.resetAllMocks();
	requirePermission.mockResolvedValue(undefined);
	findMatch.mockResolvedValue(match);
	resolveModels.mockResolvedValue({ byInferenceId: { "provider/current": modelId } });
	createBenchmark.mockImplementation(async (input) => ({ ...input, status: "draft" }));
});

describe("creating a benchmark draft from a match", () => {
	it("carries the recorded prompt, context, and resolvable models into a dataset-free draft", async () => {
		const response = await create({ modelIds: ["ignored"], prompt: "ignored" });
		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({
			status: "draft",
			modelIds: [modelId],
			sourceMatch: {
				matchId: matchId.toString(),
				prompt: match.prompt,
				context: match.context,
				unavailableModels: ["Retired model"],
			},
		});
		expect(createBenchmark.mock.calls[0][0].datasetId).toBeUndefined();
	});

	it("carries the comparison's files and the chosen model's answer", async () => {
		const file = { fileId: "f1", name: "receipt.png", mimeType: "image/png", sizeBytes: 10 };
		findMatch.mockResolvedValue({
			...match, attachments: [file], winnerInferenceId: "provider/current",
			outputs: [{ inferenceId: "provider/current", text: "Billing" }],
		});
		expect((await (await create()).json()).sourceMatch).toMatchObject({
			attachments: [{ fileId: "f1", name: "receipt.png", mimeType: "image/png" }],
			answer: { text: "Billing", modelName: "Current model" },
		});
	});

	it.each([
		["another project", { projectId: new ObjectId() }],
		["another team", { teamId: new ObjectId() }],
	])("rejects a match from %s before resolving its models", async (_label, fields) => {
		findMatch.mockResolvedValue({ ...match, ...fields });
		expect((await create()).status).toBe(404);
		expect(resolveModels).not.toHaveBeenCalled();
		expect(createBenchmark).not.toHaveBeenCalled();
	});

	it("requires read permission for the source match", async () => {
		requirePermission.mockResolvedValueOnce(undefined).mockResolvedValueOnce(new Response(null, { status: 403 }));
		expect((await create()).status).toBe(403);
		expect(findMatch).not.toHaveBeenCalled();
	});

	it("does not create a draft from an unfinished match", async () => {
		findMatch.mockResolvedValue({ ...match, status: "running" });
		expect((await create()).status).toBe(409);
		expect(createBenchmark).not.toHaveBeenCalled();
	});

	it("takes only the models asked for, also from an earlier run", async () => {
		const earlierId = new ObjectId().toString();
		findMatch.mockResolvedValue({ ...match, runs: [{ models: [{ inferenceId: "provider/earlier", displayName: "Earlier model" }, match.models[0]] }] });
		resolveModels.mockImplementation(async (ids: string[]) => ({
			byInferenceId: Object.fromEntries(ids.filter((id) => id !== "provider/retired").map((id) => [id, id === "provider/earlier" ? earlierId : modelId])),
		}));
		const response = await create({ sourceInferenceIds: ["provider/earlier"], promptChoice: null });
		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({ modelIds: [earlierId], sourceMatch: { unavailableModels: [] }, promptChoice: null });
		expect(resolveModels).toHaveBeenCalledWith(["provider/earlier"]);
	});

	it.each([[[]], [["provider/other"]], [["provider/current", "provider/other"]], ["provider/current"]])(
		"refuses models that aren't in the comparison: %j", async (sourceInferenceIds) => {
			expect((await create({ sourceInferenceIds })).status).toBe(400);
			expect(createBenchmark).not.toHaveBeenCalled();
		});

	it("starts from the prompt version it is given", async () => {
		const promptChoice = { templateId: new ObjectId().toString(), version: 2 };
		expect((await (await create({ promptChoice })).json()).promptChoice).toEqual(promptChoice);
	});
});
