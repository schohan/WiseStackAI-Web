import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../pages/api/orgs/[orgId]/evaluations/index";

const { requirePermission, findMatch, resolveModels, createEvaluation } = vi.hoisted(() => ({
	requirePermission: vi.fn(),
	findMatch: vi.fn(),
	resolveModels: vi.fn(),
	createEvaluation: vi.fn(),
}));

vi.mock("../db-config", () => ({ getMongoDb: () => ({}) }));
vi.mock("../middleware", () => ({
	requireAuth: () => ({ user: { id: "111111111111111111111111" } }),
	requirePermission,
	resolveTenantContext: (_db: unknown, params: { orgId: string }) => new ObjectId(params.orgId),
	resolveTeamIdForRequest: (_db: unknown, _request: Request, _org: ObjectId, _user: string, id: string) => new ObjectId(id),
}));
vi.mock("../features/model-matcher/workflows/matcher/model-matcher.repository", () => ({
	ModelMatcherRepository: class { findById = findMatch; },
}));
vi.mock("../features/model-registry/workflows/catalog/inference-registry.service", () => ({
	InferenceRegistryService: class { resolveCatalogModelIds = resolveModels; },
}));
vi.mock("../features/evaluations/workflows/runs/evaluation.service", () => ({
	EvaluationService: class { createEvaluation = createEvaluation; },
}));

const orgId = new ObjectId();
const teamId = new ObjectId();
const workspaceId = new ObjectId();
const matchId = new ObjectId();
const modelId = new ObjectId().toString();
const match = {
	_id: matchId, teamId, presetId: workspaceId, status: "completed",
	prompt: "Route this support request",
	context: "Use the approved routing categories",
	models: [
		{ inferenceId: "provider/current", displayName: "Current model" },
		{ inferenceId: "provider/retired", displayName: "Retired model" },
	],
};

function create(overrides: Record<string, unknown> = {}) {
	const url = new URL(`http://localhost/api/orgs/${orgId}/evaluations`);
	return POST({
		params: { orgId: orgId.toString() },
		request: new Request(url, { method: "POST", body: JSON.stringify({
			name: "Support routing", draft: true, sourceMatchId: matchId.toString(),
			teamId: teamId.toString(), presetId: workspaceId.toString(), ...overrides,
		}) }),
	} as unknown as APIContext);
}

beforeEach(() => {
	vi.resetAllMocks();
	requirePermission.mockResolvedValue(undefined);
	findMatch.mockResolvedValue(match);
	resolveModels.mockResolvedValue({ byInferenceId: { "provider/current": modelId } });
	createEvaluation.mockImplementation(async (input) => ({ ...input, status: "draft" }));
});

describe("creating an evaluation draft from a match", () => {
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
		expect(createEvaluation.mock.calls[0][0].datasetId).toBeUndefined();
	});

	it.each([
		["another workspace", { presetId: new ObjectId() }],
		["another team", { teamId: new ObjectId() }],
	])("rejects a match from %s before resolving its models", async (_label, fields) => {
		findMatch.mockResolvedValue({ ...match, ...fields });
		expect((await create()).status).toBe(404);
		expect(resolveModels).not.toHaveBeenCalled();
		expect(createEvaluation).not.toHaveBeenCalled();
	});

	it("requires read permission for the source match", async () => {
		requirePermission.mockResolvedValueOnce(undefined).mockResolvedValueOnce(new Response(null, { status: 403 }));
		expect((await create()).status).toBe(403);
		expect(findMatch).not.toHaveBeenCalled();
	});

	it("does not create a draft from an unfinished match", async () => {
		findMatch.mockResolvedValue({ ...match, status: "running" });
		expect((await create()).status).toBe(409);
		expect(createEvaluation).not.toHaveBeenCalled();
	});
});
