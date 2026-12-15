import { describe, expect, it, vi } from "vitest";
import {
	fetchActiveInferenceModelsForSelection,
	inferenceRowToRegistryModel,
	type InferenceSelectionApiRow,
} from "./inference-model-selection";

describe("inferenceRowToRegistryModel", () => {
	const row: InferenceSelectionApiRow = {
		inferenceId: "openai/gpt-4",
		name: "GPT-4",
		outputModalities: ["Chat"],
		contextTokens: 128000,
		pricing: { input1kTokens: 0.03, output1kTokens: 0.06, currency: "USD" },
		catalogModelId: "507f1f77bcf86cd799439011",
		providerLabel: "OpenAI",
		status: "active",
	};

	it("maps inference rows with catalogModelId to registry models", () => {
		const model = inferenceRowToRegistryModel(row);
		expect(model).toEqual({
			_id: "507f1f77bcf86cd799439011",
			displayName: "GPT-4",
			identifier: "openai/gpt-4",
			creatorSlug: "openai",
			provider: { name: "OpenAI" },
			capabilities: ["Chat"],
			contextWindow: 128000,
			pricing: {
				input1kTokens: 0.03,
				output1kTokens: 0.06,
				currency: "USD",
			},
		});
	});

	it("returns null when catalogModelId is missing", () => {
		expect(
			inferenceRowToRegistryModel({ ...row, catalogModelId: undefined }),
		).toBeNull();
	});

	it("drops OpenRouter latest-resolution aliases", () => {
		expect(
			inferenceRowToRegistryModel({
				...row,
				inferenceId: "~openai/gpt-latest",
				providerLabel: "~openai",
			}),
		).toBeNull();
	});
});

describe("fetchActiveInferenceModelsForSelection", () => {
	it("loads active inference models from the registry API", async () => {
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({
				models: [
					{
						inferenceId: "anthropic/claude-3",
						name: "Claude 3",
						outputModalities: ["Chat"],
						contextTokens: 200000,
						pricing: {
							input1kTokens: 0.003,
							output1kTokens: 0.015,
							currency: "USD",
						},
						catalogModelId: "abc123",
						providerLabel: "Anthropic",
					},
				],
			}),
		});
		vi.stubGlobal("fetch", fetchMock);

		const models = await fetchActiveInferenceModelsForSelection();
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/registry/inference-models?status=active&limit=15000&offset=0&sort=displayName&order=asc",
		);
		expect(models).toHaveLength(1);
		expect(models[0]?._id).toBe("abc123");

		vi.unstubAllGlobals();
	});

	it("follows pages until every active model is loaded", async () => {
		const row = {
			inferenceId: "openai/gpt-4",
			name: "GPT-4",
			outputModalities: ["Chat"],
			contextTokens: 128000,
			pricing: { input1kTokens: 0.03, output1kTokens: 0.06, currency: "USD" },
			catalogModelId: "page-1",
			providerLabel: "OpenAI",
		};
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({ models: [row], total: 2 }),
			})
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					models: [{ ...row, inferenceId: "anthropic/claude", catalogModelId: "page-2", providerLabel: "Anthropic", name: "Claude" }],
					total: 2,
				}),
			});
		vi.stubGlobal("fetch", fetchMock);

		const models = await fetchActiveInferenceModelsForSelection();
		expect(models.map((model) => model._id)).toEqual(["page-1", "page-2"]);
		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			"/api/registry/inference-models?status=active&limit=15000&offset=1&sort=displayName&order=asc",
		);

		vi.unstubAllGlobals();
	});
});
